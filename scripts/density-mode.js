// CellScope: hexagonal track-density view (toggle inside step 3).
// Loads before script.js; uses the shared dashboard state defined there.
let trackDisplayMode = "scatter";

// Assign each track to its closest center on a regular hexagonal lattice.
function makeTrackHexbins(data, x, y, left, top, radius) {
    const dx = Math.sqrt(3) * radius;
    const dy = 1.5 * radius;
    const bins = new Map();

    for (const track of data) {
        const px = x(track.duration) - left;
        const py = y(track.mean_displacement) - top;
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
        const row = Math.round(py / dy);
        let best = null;
        let distance = Infinity;

        for (let r = row - 1; r <= row + 1; r++) {
            const offset = (r & 1) * dx / 2;
            const c = Math.round((px - offset) / dx);
            const cx = c * dx + offset;
            const cy = r * dy;
            const squared = (px - cx) ** 2 + (py - cy) ** 2;
            if (squared < distance) {
                distance = squared;
                best = { key: `${r}:${c}`, x: cx + left, y: cy + top };
            }
        }
        if (!bins.has(best.key)) bins.set(best.key, { ...best, tracks: [] });
        bins.get(best.key).tracks.push(track);
    }
    return [...bins.values()];
}

function drawTrackExplorer() {
    if (trackDisplayMode === "density") drawDensityChart();
    else drawScatterChart();
}

function drawDensityChart() {
    const container = d3.select("#scatter-chart");
    container.selectAll("*").remove();
    refreshTrackHighlight = null;

    const data = getFilteredTracks();
    if (!data.length) {
        container.append("span").attr("class", "placeholder")
            .text("No tracks available.");
        return;
    }

    // Layout: plot, legend, picker, status. The picker is always present
    // (disabled until a bin is chosen) so the plot height never jumps.
    const plot = container.append("div").attr("class", "plot");
    const legend = container.append("div").attr("class", "density-legend");

    const inspector = container.append("div").attr("class", "field-explorer-controls");
    inspector.append("label").attr("for", "density-track-select").text("Track in bin");
    const trackPicker = inspector.append("select")
        .attr("id", "density-track-select")
        .property("disabled", true);
    trackPicker.append("option").attr("value", "").text("Click a hexagon first…");

    const status = container.append("div")
    .attr("class", "chart-status")
    .style("display", "none");

    const width = plot.node().clientWidth;
    const height = plot.node().clientHeight;
    const margin = { top: 20, right: 14, bottom: 46, left: 52 };
    const right = width - margin.right, bottom = height - margin.bottom;
    const radius = Math.max(7, Math.min(14, width / 70));
    const x = d3.scaleLinear()
        .domain([0, d3.max(tracks, d => d.duration)]).nice()
        .range([margin.left, right]);
    const y = d3.scaleLinear()
        .domain([0, d3.max(tracks, d => d.mean_displacement)]).nice()
        .range([bottom, margin.top]);
    const bins = makeTrackHexbins(data, x, y, margin.left, margin.top, radius);
    const maxCount = d3.max(bins, d => d.tracks.length) || 1;
    const color = d3.scaleSequentialLog(d3.interpolateRgb("#315f85", "#facc15"))
        .domain([1, Math.max(2, maxCount)]);

    const svg = makeSvg(plot, width, height, "Hexagonal density of cell tracks");
    const xTicks = Math.max(3, Math.floor((right - margin.left) / 80));
    const yTicks = Math.max(3, Math.floor((bottom - margin.top) / 45));

    svg.append("g").attr("class", "grid")
        .attr("transform", `translate(${margin.left},0)`)
        .call(d3.axisLeft(y).ticks(yTicks).tickSize(-(right - margin.left)).tickFormat(""));
    svg.append("g").attr("class", "grid")
        .attr("transform", `translate(0,${bottom})`)
        .call(d3.axisBottom(x).ticks(xTicks).tickSize(-(bottom - margin.top)).tickFormat(""));

    svg.append("defs").append("clipPath").attr("id", "track-density-clip")
        .append("rect").attr("x", margin.left).attr("y", margin.top)
        .attr("width", right - margin.left).attr("height", bottom - margin.top);

    // Point-up hexagon; all bins have the same size in chart coordinates.
    const hexPath = "M" + d3.range(6).map(i => {
        const angle = Math.PI / 3 * i - Math.PI / 2;
        return `${radius * Math.cos(angle)},${radius * Math.sin(angle)}`;
    }).join("L") + "Z";

    let activeBin = null;
    const marks = svg.append("g").attr("clip-path", "url(#track-density-clip)")
        .selectAll("path").data(bins, d => d.key).join("path")
        .attr("d", hexPath)
        .attr("transform", d => `translate(${d.x},${d.y})`)
        .attr("fill", d => color(d.tracks.length))
        .attr("stroke", "#1e293b").attr("stroke-width", 0.8)
        .attr("tabindex", 0).attr("role", "button")
        .attr("aria-pressed", "false")
        .attr("aria-label", d => `${d.tracks.length} tracks in this bin. Select to choose a track.`)
        .style("cursor", "pointer");

    addXYAxes(svg, x, y, {
        left: margin.left, right, top: margin.top, bottom, height,
        xTicks, yTicks,
        xLabel: "Track duration (frames)",
        yLabel: "Mean step displacement (px)"

    });

    legend.append("span").text(maxCount > 1 ? "Tracks per bin (log scale)" : "1 track per occupied bin");
    if (maxCount > 1) {
        const scale = legend.append("div").attr("class", "density-scale");
        scale.append("span").text("1");
        scale.append("span").attr("class", "density-gradient");
        scale.append("span").text(maxCount.toLocaleString());
    }

    const defaultStatus =
        `${data.length.toLocaleString()} tracks in ${bins.length.toLocaleString()} bins · click a hexagon, then pick a track`;
    status.text(defaultStatus);

    // A density bin can contain tracks from different fields of view.
    // Never combine their spatial coordinates into a single field map.
    let activeTracks = [];

    trackPicker.on("change", function() {
        if (this.value === "") return;
        selectTrack(activeTracks[Number(this.value)]);
    });

    function resetPicker() {
        trackPicker.selectAll("option").remove();
        trackPicker.append("option").attr("value", "").text("Click a hexagon first…");
        trackPicker.property("disabled", true);
    }

    function chooseBin(bin) {
        activeBin = activeBin === bin.key ? null : bin.key;
        marks.attr("opacity", d => activeBin === null || d.key === activeBin ? 1 : 0.2)
            .attr("stroke", d => d.key === activeBin ? "#ffffff" : "#1e293b")
            .attr("stroke-width", d => d.key === activeBin ? 2 : 0.8)
            .attr("aria-pressed", d => String(d.key === activeBin));
        hideTooltip();

        if (activeBin === null) {
            activeTracks = [];
            resetPicker();
            status.text(defaultStatus);
            return;
        }

        status.text(`${bin.tracks.length.toLocaleString()} of ${data.length.toLocaleString()} tracks in this bin`);
        activeTracks = [...bin.tracks].sort((a, b) =>
            String(a.cell_line).localeCompare(String(b.cell_line)) ||
            String(a.field).localeCompare(String(b.field), undefined, { numeric: true }) ||
            String(a.track_id).localeCompare(String(b.track_id), undefined, { numeric: true }));

        trackPicker.selectAll("option").remove();
        trackPicker.property("disabled", false);
        trackPicker.append("option").attr("value", "")
            .text(`Choose one of ${activeTracks.length} tracks…`);
        trackPicker.selectAll("option.track-option")
            .data(activeTracks).join("option")
            .attr("class", "track-option")
            .attr("value", (d, i) => i)
            .text(d => `${d.cell_line} · ${d.field} · Track ${d.track_id}`);

        // A single-track bin opens that track right away.
        if (activeTracks.length === 1) {
            trackPicker.property("value", "0");
            selectTrack(activeTracks[0]);
        } else {
            trackPicker.property("value", "");
        }
    }

    marks.on("mouseenter", function(event, d) {
        let content = `<strong>${d.tracks.length.toLocaleString()} tracks</strong><br>`;
        for (const line of cellLines) {
            const count = d.tracks.filter(t => t.cell_line === line).length;
            if (count) content += `<span style="color:${colors[line]}">${line}</span>: ${count}<br>`;
        }
        content += d.tracks.length === 1
            ? "<em>Click to follow this track</em>"
            : "<em>Click, then choose a track below</em>";
        showTooltip(event, content);
    }).on("mousemove", moveTooltip)
      .on("mouseleave", hideTooltip)
      .on("click", (event, d) => chooseBin(d))
      .on("keydown", (event, d) => {
          if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              chooseBin(d);
          }
      });
}

function setTrackDisplayMode(mode) {
    if (trackDisplayMode === mode) return;
    trackDisplayMode = mode;
    d3.select("#scatter-mode").classed("active", mode === "scatter")
        .attr("aria-pressed", String(mode === "scatter"));
    d3.select("#density-mode").classed("active", mode === "density")
        .attr("aria-pressed", String(mode === "density"));
    hideTooltip();
    // The animation keeps showing the current field/track.
    drawTrackExplorer();
}

d3.select("#scatter-mode").attr("aria-pressed", "true")
    .on("click", () => setTrackDisplayMode("scatter"));
d3.select("#density-mode").attr("aria-pressed", "false")
    .on("click", () => setTrackDisplayMode("density"));
