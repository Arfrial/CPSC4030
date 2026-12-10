// CellScope: single-screen dashboard.
// Flow: (1) cell line chips -> (2) movement over time -> (3) pick a track -> (4) watch it move.

const DATA_PATH = "data/processed/";

const cellLines = [
    "HEK293T",
    "MCF10A",
    "MDA-MB-231",
    "U87"
];

const colors = {
    "HEK293T": "#60a5fa",
    "MCF10A": "#2dd4bf",
    "MDA-MB-231": "#fb923c",
    "U87": "#a78bfa"
};

let fields = [];
let tracks = [];
let frameData = [];

let selectedCellLine = "all";
let selectedField = "all";
let selectedTrack = null;

// Set by the active track view so a new selection can be highlighted
// without a full redraw (null in density mode).
let refreshTrackHighlight = null;

const tooltip = d3.select("#tooltip");

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function showTooltip(event, html) {
    tooltip.html(html).style("visibility", "visible");
    moveTooltip(event);
}

// Keep the tooltip on screen: flip to the left/top near the viewport edges.
function moveTooltip(event) {
    const node = tooltip.node();
    const pad = 15;
    let left = event.pageX + pad;
    let top = event.pageY + pad;
    if (event.clientX + pad + node.offsetWidth > window.innerWidth) {
        left = event.pageX - pad - node.offsetWidth;
    }
    if (event.clientY + pad + node.offsetHeight > window.innerHeight) {
        top = event.pageY - pad - node.offsetHeight;
    }
    tooltip.style("left", `${Math.max(0, left)}px`).style("top", `${Math.max(0, top)}px`);
}

function hideTooltip() {
    tooltip.style("visibility", "hidden");
}

// Measure a .plot container so charts are drawn at their real pixel size.
function plotSize(plot) {
    const node = plot.node();
    return {
        width: Math.max(240, node.clientWidth),
        height: Math.max(160, node.clientHeight)
    };
}

function makeSvg(plot, width, height, label) {
    return plot.append("svg")
        .attr("width", width)
        .attr("height", height)
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("role", "group")
        .attr("aria-label", label);
}

function addXYAxes(svg, x, y, { left, top, bottom, right, height, xTicks, yTicks, xLabel, yLabel, xFormat = null }) {
    const xAxis = d3.axisBottom(x).ticks(xTicks);
    if (xFormat) xAxis.tickFormat(xFormat);

    svg.append("g").attr("class", "axis")
        .attr("transform", `translate(0,${bottom})`)
        .call(xAxis);
    svg.append("g").attr("class", "axis")
        .attr("transform", `translate(${left},0)`)
        .call(d3.axisLeft(y).ticks(yTicks));

    svg.append("text").attr("class", "axis-label")
        .attr("x", (left + right) / 2).attr("y", height - 4)
        .attr("text-anchor", "middle").text(xLabel);
    svg.append("text").attr("class", "axis-label")
        .attr("transform", "rotate(-90)")
        .attr("x", -(top + bottom) / 2).attr("y", 12)
        .attr("text-anchor", "middle").text(yLabel);
}

// Briefly highlight the panel that represents the next step.
function pulsePanel(id) {
    const panel = d3.select(`#${id}`);
    panel.classed("pulse", false);
    void panel.node().offsetWidth; // restart the CSS animation
    panel.classed("pulse", true);
}

// ---------------------------------------------------------------------------
// Data loading and filters
// ---------------------------------------------------------------------------

async function loadData() {
    try {
        [fields, tracks, frameData] = await Promise.all([
            d3.csv(DATA_PATH + "fields.csv", d3.autoType),
            d3.csv(DATA_PATH + "tracks.csv", d3.autoType),
            d3.csv(DATA_PATH + "field_frames.csv", d3.autoType)
        ]);

        updateFieldOptions();
        updateDashboard();
    } catch (error) {
        console.error("Error initializing dashboard:", error);
        d3.select("#summary-line").text("Unable to load data. Serve this folder with a local web server.");
    }
}

function getFilteredFields() {
    return fields.filter(d =>
        (selectedCellLine === "all" || d.cell_line === selectedCellLine) &&
        (selectedField === "all" || d.field_key === selectedField)
    );
}

function getFilteredTracks() {
    return tracks.filter(d =>
        (selectedCellLine === "all" || d.cell_line === selectedCellLine) &&
        (selectedField === "all" || d.field_key === selectedField) &&
        Number.isFinite(d.mean_displacement) &&
        d.valid_steps > 0
    );
}

function updateFieldOptions() {
    const availableFields = fields.filter(d =>
        selectedCellLine === "all" || d.cell_line === selectedCellLine);

    const dropdown = d3.select("#field");
    dropdown.selectAll("option").remove();
    dropdown.append("option").attr("value", "all").text("All fields");
    dropdown.selectAll("option.field-option")
        .data(availableFields)
        .join("option")
        .attr("class", "field-option")
        .attr("value", d => d.field_key)
        .text(d => `${d.cell_line} · ${d.field}`);
    dropdown.property("value", selectedField);
}

function updateSummary() {
    const filtered = getFilteredFields();
    const observations = d3.sum(filtered, d => d.observations);
    const trackCount = d3.sum(filtered, d => d.tracks);
    const lineCount = new Set(filtered.map(d => d.cell_line)).size;

    d3.select("#summary-line").text(
        `${observations.toLocaleString()} observations · ` +
        `${trackCount.toLocaleString()} tracks · ` +
        `${lineCount} cell line${lineCount === 1 ? "" : "s"} · ` +
        `${filtered.length} field${filtered.length === 1 ? "" : "s"}`
    );
}

// ---------------------------------------------------------------------------
// Step 1: cell line chips (filter + legend + mean displacement)
// ---------------------------------------------------------------------------

function drawCellLineChips() {
    const data = cellLines.map(line => {
        const matching = fields.filter(d => d.cell_line === line);
        const steps = d3.sum(matching, d => d.valid_steps);
        return {
            cell_line: line,
            mean: steps > 0 ? d3.sum(matching, d => d.sum_displacement) / steps : 0,
            tracks: d3.sum(matching, d => d.tracks),
            fields: matching.length
        };
    });

    d3.select("#cell-line-chips")
        .selectAll("button.chip")
        .data(data, d => d.cell_line)
        .join(enter => {
            const chip = enter.append("button")
                .attr("type", "button")
                .attr("class", "chip");
            chip.append("span").attr("class", "dot")
                .style("background", d => colors[d.cell_line]);
            chip.append("span").attr("class", "chip-name").text(d => d.cell_line);
            chip.append("span").attr("class", "chip-value")
                .text(d => `${d.mean.toFixed(1)} px`);
            chip.attr("aria-label", d =>
                `${d.cell_line}, mean step displacement ${d.mean.toFixed(2)} pixels`)
                .on("click", (event, d) => selectCellLine(d.cell_line))
                .on("mouseenter", (event, d) => showTooltip(event,
                    `<strong style="color:${colors[d.cell_line]}">${d.cell_line}</strong><br>` +
                    `Mean step displacement: ${d.mean.toFixed(2)} px<br>` +
                    `${d.tracks.toLocaleString()} tracks in ${d.fields} fields<br>` +
                    `<em>${selectedCellLine === d.cell_line ? "Click to show all lines" : "Click to filter"}</em>`))
                .on("mousemove", moveTooltip)
                .on("mouseleave", hideTooltip);
            return chip;
        })
        .style("--chip-color", d => colors[d.cell_line])
        .classed("active", d => selectedCellLine === d.cell_line)
        .classed("dimmed", d => selectedCellLine !== "all" && selectedCellLine !== d.cell_line)
        .attr("aria-pressed", d => String(selectedCellLine === d.cell_line));
}

function selectCellLine(line) {
    selectedCellLine = selectedCellLine === line ? "all" : line;
    selectedField = "all";
    hideTooltip();
    updateFieldOptions();
    updateDashboard();
    pulsePanel("panel-tracks");
}

// ---------------------------------------------------------------------------
// Step 2: movement over time (line chart, synced with the animation)
// ---------------------------------------------------------------------------

// Frame marker shared with the field explorer.
let lineFrameMarker = null;

function updateFrameMarker(frame) {
    if (!lineFrameMarker) return;
    const { x, group, min, max, left, right } = lineFrameMarker;
    if (frame === null || frame === undefined || frame < min || frame > max) {
        group.style("visibility", "hidden");
        return;
    }
    const px = x(frame);
    group.style("visibility", "visible").attr("transform", `translate(${px},0)`);
    group.select("text")
        .attr("text-anchor", px > right - 40 ? "end" : px < left + 40 ? "start" : "middle")
        .text(`▶ ${frame}`);
}

function drawLineChart() {
    const container = d3.select("#line-chart");
    container.selectAll("*").remove();
    lineFrameMarker = null;

    const filtered = frameData.filter(d =>
        (selectedCellLine === "all" || d.cell_line === selectedCellLine) &&
        (selectedField === "all" || d.field_key === selectedField) &&
        d.valid_steps > 0 &&
        Number.isFinite(d.mean_displacement)
    );

    if (filtered.length === 0) {
        container.append("span").attr("class", "placeholder")
            .text("No movement data available.");
        return;
    }

    // Field-balanced average for each cell line and frame.
    const grouped = d3.rollups(
        filtered,
        values => ({
            mean: d3.mean(values, d => d.mean_displacement),
            fields: values.length
        }),
        d => d.cell_line,
        d => d.frame
    );

    const minFrame = d3.min(filtered, d => d.frame);
    const maxFrame = d3.max(filtered, d => d.frame);

    const series = grouped.map(([line, frames]) => {
        const frameMap = new Map(frames);
        return {
            cell_line: line,
            values: d3.range(minFrame, maxFrame + 1).map(frame => ({
                frame,
                mean: frameMap.get(frame)?.mean ?? null,
                fields: frameMap.get(frame)?.fields ?? 0
            }))
        };
    });

    const plot = container.append("div").attr("class", "plot");
    const { width, height } = plotSize(plot);
    const margin = { top: 16, right: 14, bottom: 34, left: 52 };
    const left = margin.left, right = width - margin.right;
    const top = margin.top, bottom = height - margin.bottom;

    const svg = makeSvg(plot, width, height, "Cell movement over time");

    const x = d3.scaleLinear()
        .domain([minFrame, Math.max(minFrame + 1, maxFrame)])
        .range([left, right]);
    const maximum = d3.max(series.flatMap(d => d.values), d => d.mean);
    const y = d3.scaleLinear()
        .domain([0, Math.max(1, maximum * 1.1)]).nice()
        .range([bottom, top]);

    const xTicks = Math.max(3, Math.floor((right - left) / 70));
    const yTicks = Math.max(3, Math.floor((bottom - top) / 40));

    svg.append("g").attr("class", "grid")
        .attr("transform", `translate(${left},0)`)
        .call(d3.axisLeft(y).ticks(yTicks).tickSize(-(right - left)).tickFormat(""));

    addXYAxes(svg, x, y, {
        left, right, top, bottom, height, xTicks, yTicks,
        xLabel: "Frame",
        yLabel: "Mean displacement (px)",
        xFormat: d3.format("d")
    });

    const lineGenerator = d3.line()
        .defined(d => Number.isFinite(d.mean))
        .x(d => x(d.frame))
        .y(d => y(d.mean));

    svg.selectAll(".movement-line")
        .data(series)
        .join("path")
        .attr("class", "movement-line")
        .attr("fill", "none")
        .attr("stroke", d => colors[d.cell_line])
        .attr("stroke-width", 1.5)
        .attr("stroke-linejoin", "round")
        .attr("d", d => lineGenerator(d.values));

    // Animation frame marker (driven by the field explorer).
    const markerGroup = svg.append("g")
        .attr("class", "frame-marker")
        .attr("pointer-events", "none")
        .style("visibility", "hidden");
    markerGroup.append("line").attr("y1", top).attr("y2", bottom);
    markerGroup.append("text").attr("y", top - 4);
    lineFrameMarker = { x, group: markerGroup, min: minFrame, max: maxFrame, left, right };

    // Hover readout
    const hoverLine = svg.append("line")
        .attr("y1", top).attr("y2", bottom)
        .attr("stroke", "#cbd5e1")
        .attr("stroke-dasharray", "4 4")
        .attr("pointer-events", "none")
        .style("visibility", "hidden");
    const hoverPoints = svg.append("g").attr("pointer-events", "none");

    function frameAt(event) {
        const [mouseX] = d3.pointer(event, svg.node());
        return Math.max(minFrame, Math.min(maxFrame, Math.round(x.invert(mouseX))));
    }

    svg.append("rect")
        .attr("x", left).attr("y", top)
        .attr("width", right - left).attr("height", bottom - top)
        .attr("fill", "transparent")
        .style("cursor", "pointer")
        .on("mousemove", function(event) {
            const frame = frameAt(event);
            hoverLine.attr("x1", x(frame)).attr("x2", x(frame)).style("visibility", "visible");

            const current = series.map(d => ({
                cell_line: d.cell_line,
                ...d.values[frame - minFrame]
            })).filter(d => Number.isFinite(d.mean));

            hoverPoints.selectAll("circle")
                .data(current)
                .join("circle")
                .attr("cx", x(frame))
                .attr("cy", d => y(d.mean))
                .attr("r", 4)
                .attr("fill", d => colors[d.cell_line])
                .attr("stroke", "#ffffff")
                .attr("stroke-width", 1);

            let content = `<strong>Frame ${frame}</strong><br>`;
            current.forEach(d => {
                content += `<span style="color:${colors[d.cell_line]}">${d.cell_line}</span>: ` +
                    `${d.mean.toFixed(2)} px (${d.fields} field${d.fields === 1 ? "" : "s"})<br>`;
            });
            if (current.length === 0) content += "No valid movement data<br>";
            content += "<em>Click to jump the animation here</em>";
            showTooltip(event, content);
        })
        .on("mouseleave", function() {
            hoverLine.style("visibility", "hidden");
            hoverPoints.selectAll("circle").remove();
            hideTooltip();
        })
        .on("click", function(event) {
            setFieldFrame(frameAt(event));
        });

    updateFrameMarker(fieldExplorerView ? fieldExplorerView.frame : null);
}

// ---------------------------------------------------------------------------
// Step 3: track scatterplot (density toggle lives in density-mode.js)
// ---------------------------------------------------------------------------

function drawScatterChart() {
    const container = d3.select("#scatter-chart");
    container.selectAll("*").remove();
    refreshTrackHighlight = null;

    const data = getFilteredTracks();
    if (data.length === 0) {
        container.append("span").attr("class", "placeholder")
            .text("No tracks available.");
        return;
    }

    const plot = container.append("div").attr("class", "plot");
    const status = container.append("div").attr("class", "chart-status");

    const { width, height } = plotSize(plot);
    const margin = { top: 10, right: 14, bottom: 38, left: 52 };
    const left = margin.left, right = width - margin.right;
    const top = margin.top, bottom = height - margin.bottom;

    const svg = makeSvg(plot, width, height, "Interactive cell track scatterplot");

    // Consistent scales across filters, so positions are comparable.
    const x = d3.scaleLinear()
        .domain([0, d3.max(tracks, d => d.duration)]).nice()
        .range([left, right]);
    const y = d3.scaleLinear()
        .domain([0, d3.max(tracks, d => d.mean_displacement)]).nice()
        .range([bottom, top]);

    const xTicks = Math.max(3, Math.floor((right - left) / 80));
    const yTicks = Math.max(3, Math.floor((bottom - top) / 45));

    svg.append("g").attr("class", "grid")
        .attr("transform", `translate(${left},0)`)
        .call(d3.axisLeft(y).ticks(yTicks).tickSize(-(right - left)).tickFormat(""));
    svg.append("g").attr("class", "grid")
        .attr("transform", `translate(0,${bottom})`)
        .call(d3.axisBottom(x).ticks(xTicks).tickSize(-(bottom - top)).tickFormat(""));

    addXYAxes(svg, x, y, {
        left, right, top, bottom, height, xTicks, yTicks,
        xLabel: "Track duration (frames)",
        yLabel: "Mean step displacement (px)"
    });

    const pointRadius = width < 500 ? 2.6 : 3.2;

    const points = svg.append("g")
        .attr("pointer-events", "none")
        .selectAll("circle")
        .data(data, d => d.track_key)
        .join("circle")
        .attr("cx", d => x(d.duration))
        .attr("cy", d => y(d.mean_displacement))
        .attr("fill", d => colors[d.cell_line]);

    function updatePointStyles() {
        const key = selectedTrack?.track_key;
        points
            .attr("r", d => d.track_key === key ? pointRadius * 2 : pointRadius)
            .attr("opacity", d => key === undefined ? 0.45 : d.track_key === key ? 1 : 0.25)
            .attr("stroke", d => d.track_key === key ? "#ffffff" : "none")
            .attr("stroke-width", 2);
        // Draw the selected track on top.
        points.filter(d => d.track_key === key).raise();

        status.text(selectedTrack
            ? `Following ${selectedTrack.cell_line} · ${selectedTrack.field} · Track ${selectedTrack.track_id} in ④`
            : `${data.length.toLocaleString()} tracks · click one to follow it in ④`);
    }
    refreshTrackHighlight = updatePointStyles;
    updatePointStyles();

    // Nearest-point lookup so small dots are easy to hit.
    const pointIndex = d3.quadtree()
        .x(d => x(d.duration))
        .y(d => y(d.mean_displacement))
        .addAll(data);

    const hoverPoint = svg.append("circle")
        .attr("r", pointRadius * 2)
        .attr("fill", "none")
        .attr("stroke", "#ffffff")
        .attr("stroke-width", 1.5)
        .attr("pointer-events", "none")
        .style("visibility", "hidden");

    // Transparent hit area over the plot.
    svg.append("rect")
        .attr("x", left).attr("y", top)
        .attr("width", right - left).attr("height", bottom - top)
        .attr("fill", "transparent")
        .on("mousemove", function(event) {
            const [mx, my] = d3.pointer(event, svg.node());
            const nearest = pointIndex.find(mx, my, 12);
            if (!nearest) {
                hideTooltip();
                hoverPoint.style("visibility", "hidden");
                d3.select(this).style("cursor", "default");
                return;
            }
            d3.select(this).style("cursor", "pointer");
            hoverPoint
                .attr("cx", x(nearest.duration))
                .attr("cy", y(nearest.mean_displacement))
                .style("visibility", "visible");
            showTooltip(event, `
                <strong style="color:${colors[nearest.cell_line]}">${nearest.cell_line}</strong><br>
                Field: ${nearest.field} · Track ${nearest.track_id}<br>
                Frames ${nearest.start_frame}–${nearest.end_frame} (${nearest.duration})<br>
                Mean displacement: ${nearest.mean_displacement.toFixed(2)} px<br>
                Divisions: ${nearest.divisions}<br>
                <em>Click to follow this track</em>
            `);
        })
        .on("mouseleave", function() {
            hideTooltip();
            hoverPoint.style("visibility", "hidden");
        })
        .on("click", function(event) {
            const [mx, my] = d3.pointer(event, svg.node());
            const nearest = pointIndex.find(mx, my, 12);
            if (nearest) selectTrack(nearest);
        });
}

// Follow one track: highlight it and animate its field from the track's start.
function selectTrack(track) {
    selectedTrack = track;
    hideTooltip();
    if (refreshTrackHighlight) refreshTrackHighlight();
    drawFieldExplorer({ track, autoplay: true });
    pulsePanel("panel-field");
}

// ---------------------------------------------------------------------------
// Dashboard refresh and controls
// ---------------------------------------------------------------------------

function updateDashboard() {
    hideTooltip();
    selectedTrack = null;

    updateSummary();
    drawCellLineChips();
    drawLineChart();
    drawTrackExplorer();
    drawFieldExplorer({ autoplay: false });
}

// Redraw at the new size without losing the current selection or frame.
function redrawForResize() {
    if (!fields.length) return;
    hideTooltip();
    drawLineChart();
    drawTrackExplorer();
    refreshFieldExplorer();
}

// Watch the dashboard itself (not just the window), so charts also refit
// when the header wraps or the layout settles after loading.
let resizeTimer = null;
let lastDashboardSize = "";
new ResizeObserver(entries => {
    const { width, height } = entries[0].contentRect;
    const size = `${Math.round(width)}x${Math.round(height)}`;
    if (size === lastDashboardSize) return;
    const firstObservation = lastDashboardSize === "";
    lastDashboardSize = size;
    if (firstObservation) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(redrawForResize, 150);
}).observe(document.querySelector(".dashboard"));

d3.select("#field").on("change", function() {
    selectedField = this.value;

    if (selectedField !== "all") {
        const field = fields.find(d => d.field_key === selectedField);
        if (field) selectedCellLine = field.cell_line;
    }

    updateFieldOptions();
    updateDashboard();
});

d3.select("#reset-filters").on("click", function() {
    selectedCellLine = "all";
    selectedField = "all";
    updateFieldOptions();
    updateDashboard();
});

// "About the data" popover
const infoButton = d3.select("#info-button");
const infoPopover = d3.select("#info-popover");

function setInfoOpen(open) {
    infoPopover.property("hidden", !open);
    infoButton.attr("aria-expanded", String(open));
}

infoButton.on("click", event => {
    event.stopPropagation();
    setInfoOpen(infoPopover.property("hidden"));
});

document.addEventListener("click", event => {
    if (!infoPopover.property("hidden") && !infoPopover.node().contains(event.target)) {
        setInfoOpen(false);
    }
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") setInfoOpen(false);
});

loadData();
