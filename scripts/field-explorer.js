// CellScope: step 4, animated field-of-view explorer.
// Loads before script.js; uses the shared dashboard state defined there.

const fieldExplorerCache = new Map();
let fieldExplorerTimer = null;
let fieldExplorerRequest = 0;

// The field currently on screen, kept so it can be redrawn on resize
// and controlled from other views (e.g. the line chart).
let fieldExplorerView = null;

// Base playback interval at 1x; the user-selected speed divides it.
const FIELD_PLAYBACK_MS = 120;
const FIELD_SPEEDS = [0.5, 1, 2, 4, 8];
let fieldPlaybackSpeed = 1; // kept across redraws and new selections
const TRACK_HIGHLIGHT = "#fbbf24";
const DIVISION_COLOR = "#f472b6";

function stopFieldPlayback() {
    clearInterval(fieldExplorerTimer);
    fieldExplorerTimer = null;
}

// Convert compact rows using their declared column names.
function prepareFieldExplorer(raw) {
    const frames = new Map();
    const trackMap = new Map();

    for (const [id, rows] of Object.entries(raw.tracks)) {
        const observations = rows.map(row => ({
            ...Object.fromEntries(raw.columns.map((name, i) => [name, row[i]])),
            track_id: id
        })).filter(d => Number.isFinite(d.x) && Number.isFinite(d.y));

        // Connect only explicitly linked parent/child observations in this track.
        // Do not connect consecutive rows: a lineage can branch during division.
        const byCell = new Map(observations.map(d => [String(d.cell_id), d]));
        const edges = [];
        for (const child of observations) {
            const parent = byCell.get(String(child.parent_id));
            if (parent && parent.frame < child.frame) {
                edges.push({ parent, child });
            }
            if (!frames.has(child.frame)) frames.set(child.frame, []);
            frames.get(child.frame).push(child);
        }
        trackMap.set(id, { observations, edges });
    }
    return { frames, trackMap };
}

function loadFieldData(field) {
    if (!fieldExplorerCache.has(field.field_key)) {
        const pending = d3.json(DATA_PATH + field.path)
            .then(prepareFieldExplorer)
            .catch(error => {
                fieldExplorerCache.delete(field.field_key);
                throw error;
            });
        fieldExplorerCache.set(field.field_key, pending);
    }
    return fieldExplorerCache.get(field.field_key);
}

// With no field or track chosen, show the first field of the selected
// cell line (or the first field overall) so the animation is never empty.
function defaultFieldKey() {
    const candidate = fields.find(d =>
        selectedCellLine === "all" || d.cell_line === selectedCellLine);
    return candidate ? candidate.field_key : null;
}

async function drawFieldExplorer({ track = null, autoplay = false, frame = null } = {}) {
    stopFieldPlayback();
    hideTooltip();
    const request = ++fieldExplorerRequest;
    const container = d3.select("#trajectory-chart");
    fieldExplorerView = null;
    updateFrameMarker(null);

    let key = track ? track.field_key : selectedField;
    const isDefault = !track && key === "all";
    if (isDefault) key = defaultFieldKey();

    const field = fields.find(d => d.field_key === key);
    if (!field) {
        fieldExplorerView = null;
        updateFrameMarker(null);
        container.selectAll("*").remove();
        container.append("p").attr("class", "placeholder")
            .text("No field of view available.");
        return;
    }

    if (!fieldExplorerCache.has(key)) {
        container.selectAll("*").remove();
        container.append("p").attr("class", "placeholder")
            .text("Loading field of view…");
    }

    try {
        const data = await loadFieldData(field);
        // Ignore stale requests if the user changed selection during loading.
        if (request !== fieldExplorerRequest) return;
        container.selectAll("*").remove();
        renderFieldExplorer(container, field, data, track, { isDefault, autoplay, frame });
    } catch (error) {
        if (request !== fieldExplorerRequest) return;
        console.error("Field explorer error:", error);
        fieldExplorerView = null;
        updateFrameMarker(null);
        container.selectAll("*").remove();
        container.append("p").attr("class", "placeholder")
            .text("Unable to load this field. Select another field or reset and try again.");
    }
}

// Redraw the current field at the new panel size, keeping frame and play state.
function refreshFieldExplorer() {
    if (!fieldExplorerView) return;
    const { field, data, track, isDefault, frame } = fieldExplorerView;
    const playing = fieldExplorerTimer !== null;
    stopFieldPlayback();
    const container = d3.select("#trajectory-chart");
    container.selectAll("*").remove();
    renderFieldExplorer(container, field, data, track, { isDefault, autoplay: playing, frame });
}

// Jump the animation to a frame (used by the line chart).
function setFieldFrame(frame) {
    if (fieldExplorerView) fieldExplorerView.jump(frame);
}

function renderFieldExplorer(container, field, data, track, { isDefault, autoplay, frame: startFrame }) {
    const minFrame = field.start_frame;
    const maxFrame = field.end_frame;
    const clampFrame = f => Math.max(minFrame, Math.min(maxFrame, f));
    let frame = clampFrame(startFrame ?? (track ? track.start_frame : minFrame));

    const activeID = track ? String(track.track_id) : null;
    const active = activeID === null ? null : data.trackMap.get(activeID);
    const color = colors[field.cell_line];

    // Title
    const title = container.append("div").attr("class", "field-explorer-title");
    title.append("span").style("color", color).text(field.cell_line);
    title.append("span").text(` · ${field.field}`);
    if (isDefault) {
        title.append("span").attr("class", "default-note")
            .text(" · default field. Click a track in ③ to follow it.");
    }

    // Playback controls
    const controls = container.append("div").attr("class", "field-explorer-controls");
    const play = controls.append("button").attr("type", "button").text("Play");
    const slider = controls.append("input")
        .attr("type", "range")
        .attr("min", minFrame).attr("max", maxFrame).attr("step", 1)
        .attr("aria-label", "Field of view frame");
    const frameLabel = controls.append("span").attr("class", "field-frame-label");
    const speedSelect = controls.append("select")
        .attr("class", "speed-select")
        .attr("aria-label", "Playback speed")
        .attr("title", "Playback speed");
    speedSelect.selectAll("option")
        .data(FIELD_SPEEDS)
        .join("option")
        .attr("value", d => d)
        .text(d => `${d}×`);
    speedSelect.property("value", fieldPlaybackSpeed);

    // Plot area takes the remaining height; info lines sit below it.
    const plot = container.append("div").attr("class", "plot");

    if (track) {
        container.append("div").attr("class", "track-line").html(
            `<strong>Track ${track.track_id}</strong> · frames ${track.start_frame}–${track.end_frame}` +
            ` · ${track.duration} frames · mean ${track.mean_displacement.toFixed(2)} px/step` +
            ` · ${track.divisions} division${track.divisions === 1 ? "" : "s"}`);
    }

    const legend = container.append("div").attr("class", "field-explorer-legend");
    function legendItem(c, text) {
        const item = legend.append("span");
        item.append("span").attr("class", "field-legend-dot").style("background", c);
        item.append("span").text(text);
    }
    legendItem(color, "Cell center");
    legendItem(DIVISION_COLOR, "Division annotated");
    if (active) legendItem(TRACK_HIGHLIGHT, "Selected lineage (dashed = skipped frames)");

    const status = container.append("div").attr("class", "chart-status");

    // Equal pixels-per-unit in both directions; the common extent covers
    // every centroid in all 25 fields. Image Y increases downward.
    const { width, height } = plotSize(plot);
    const m = { left: 50, right: 10, top: 6, bottom: 34 };
    const innerW = width - m.left - m.right;
    const innerH = height - m.top - m.bottom;
    const k = Math.max(0.05, Math.min(innerW / 1250, innerH / 930));
    const left = m.left + (innerW - 1250 * k) / 2;
    const top = m.top + (innerH - 930 * k) / 2;
    const right = left + 1250 * k;
    const bottom = top + 930 * k;
    const x = d3.scaleLinear().domain([-10, 1240]).range([left, right]);
    const y = d3.scaleLinear().domain([-10, 920]).range([top, bottom]);
    const radius = Math.max(2, Math.min(6, 7.5 * k));

    const svg = makeSvg(plot, width, height, "Spatial cell centroid map");

    svg.append("rect").attr("x", left).attr("y", top)
        .attr("width", right - left).attr("height", bottom - top)
        .attr("fill", "#0b1220").attr("stroke", "#334155");
    svg.append("g").attr("class", "grid").attr("transform", `translate(0,${bottom})`)
        .call(d3.axisBottom(x).ticks(6).tickSize(-(bottom - top)).tickFormat(""));
    svg.append("g").attr("class", "grid").attr("transform", `translate(${left},0)`)
        .call(d3.axisLeft(y).ticks(5).tickSize(-(right - left)).tickFormat(""));
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${bottom})`)
        .call(d3.axisBottom(x).ticks(6));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${left},0)`)
        .call(d3.axisLeft(y).ticks(5));
    svg.append("text").attr("class", "axis-label")
        .attr("x", (left + right) / 2).attr("y", bottom + 30)
        .attr("text-anchor", "middle").text("X position (px)");
    svg.append("text").attr("class", "axis-label")
        .attr("transform", "rotate(-90)")
        .attr("x", -(top + bottom) / 2).attr("y", left - 38)
        .attr("text-anchor", "middle").text("Y position (px)");

    // Faint full lineage gives context; bright segments show elapsed movement.
    const edges = svg.append("g").attr("pointer-events", "none")
        .selectAll("line").data(active ? active.edges : []).join("line")
        .attr("x1", d => x(d.parent.x)).attr("y1", d => y(d.parent.y))
        .attr("x2", d => x(d.child.x)).attr("y2", d => y(d.child.y))
        .attr("stroke", TRACK_HIGHLIGHT).attr("stroke-width", 1.6)
        .attr("stroke-dasharray", d => d.child.frame - d.parent.frame > 1 ? "4 3" : null);
    const cellLayer = svg.append("g");

    function showFrame() {
        slider.property("value", frame);
        frameLabel.text(`Frame ${frame} / ${maxFrame}`);
        hideTooltip();
        const cells = data.frames.get(frame) || [];
        const activeCount = activeID === null ? 0
            : cells.filter(d => d.track_id === activeID).length;
        status.text(`${cells.length} annotated cells in this frame` +
            (active ? ` · ${activeCount} in selected track` : ""));
        edges.attr("stroke-opacity", d => d.child.frame <= frame ? 0.95 : 0.18);
        cellLayer.selectAll("circle")
            .data(cells, d => d.track_id + ":" + d.cell_id)
            .join("circle")
            .attr("cx", d => x(d.x)).attr("cy", d => y(d.y))
            .attr("r", d => d.track_id === activeID ? radius * 1.5 : radius)
            .attr("fill", d => d.track_id === activeID ? TRACK_HIGHLIGHT : d.division ? DIVISION_COLOR : color)
            .attr("fill-opacity", d => !active || d.track_id === activeID ? 0.95 : 0.45)
            .attr("stroke", d => d.division ? DIVISION_COLOR : d.track_id === activeID ? "#ffffff" : "none")
            .attr("stroke-width", d => d.division ? 1.6 : 1)
            .style("cursor", "crosshair")
            .on("mouseenter mousemove", function(event, d) {
                showTooltip(event,
                    `<strong>${field.cell_line} · ${field.field}</strong><br>` +
                    `Frame: ${d.frame}<br>Track: ${d.track_id}<br>Cell: ${d.cell_id}<br>` +
                    `Position: (${d.x.toFixed(1)}, ${d.y.toFixed(1)}) px<br>` +
                    `Displacement: ${Number.isFinite(d.displacement) ? d.displacement.toFixed(2) + " px" : "Not available"}<br>` +
                    `Behavior: ${d.lifecycle || "Unknown"}<br>Division: ${d.division ? "Yes" : "No"}`);
            })
            .on("mouseleave", hideTooltip);

        // Keep the line chart's frame marker in sync with the animation.
        if (fieldExplorerView) fieldExplorerView.frame = frame;
        updateFrameMarker(frame);
    }

    function pause() {
        stopFieldPlayback();
        play.text("Play");
    }

    function startPlayback() {
        stopFieldPlayback();
        if (frame >= maxFrame) { frame = minFrame; showFrame(); }
        play.text("Pause");
        // Playback is a visualization speed, not the source recording interval.
        // Above ~60 fps (8x) we advance several frames per tick instead.
        const interval = FIELD_PLAYBACK_MS / fieldPlaybackSpeed;
        const tick = Math.max(16, interval);
        const step = Math.max(1, Math.round(tick / interval));
        fieldExplorerTimer = setInterval(() => {
            if (frame >= maxFrame) { pause(); return; }
            frame = Math.min(maxFrame, frame + step);
            showFrame();
            if (frame >= maxFrame) pause();
        }, tick);
    }

    speedSelect.on("change", function() {
        fieldPlaybackSpeed = Number(this.value);
        // Apply immediately if playing; otherwise it's used on the next Play.
        if (fieldExplorerTimer !== null) startPlayback();
    });

    slider.on("input", function() {
        pause();
        frame = Number(this.value);
        showFrame();
    });
    play.on("click", () => {
        if (fieldExplorerTimer !== null) pause();
        else startPlayback();
    });

    fieldExplorerView = {
        field, data, track, isDefault, frame,
        jump(target) {
            pause();
            frame = clampFrame(target);
            showFrame();
        }
    };

    showFrame();
    if (autoplay) startPlayback();
}
