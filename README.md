# CellScope | Interactive Cell Behavior Explorer

**CPSC 4030 – Data Visualization**  
Clemson University | Fall 2026

## Project Overview

CellScope is an interactive data visualization dashboard designed to explore and compare cell movement and behavior across different cell lines. The application allows users to investigate movement patterns, track durations, spatial positions, and individual cell trajectories through coordinated interactive visualizations.

The goal of this project is to make large-scale cell tracking data easier to interpret by allowing users to explore both overall movement patterns and individual cell behavior.

## Live Website

[Launch CellScope](https://arfrial.github.io/CPSC4030/)

## Dashboard Preview

![CellScope Dashboard](screenshots/dashboard.png)

## Dataset

The application uses ground truth (GT) cell tracking data containing annotated cell positions across multiple fields of view and frames.

The processed dataset contains:

- 229,890 cell observations
- 3,230 individual cell tracks
- 25 fields of view
- 4 different cell lines

| Cell Line | Fields of View |
|---|---:|
| HEK293T | 6 |
| MCF10A | 9 |
| MDA-MB-231 | 6 |
| U87 | 4 |
| **Total** | **25** |

The data was processed and organized into CSV and JSON files to support interactive exploration within the browser.

## Features and User Instructions

### 1. Choose a Cell Line

The cell line selection panel allows users to compare movement across the four available cell lines.

- Select a cell line to filter the dashboard.
- Use the field dropdown to explore a specific field of view.
- View the average displacement associated with each cell line.
- Click **Reset** to return to the default dashboard state.
- Click **About the data** for additional dataset information.

### 2. Movement Over Time

The line chart displays the mean step displacement of cells across frames.

This visualization allows users to identify movement trends, compare cell lines, and investigate periods of increased cell activity.

- Compare movement patterns across cell lines.
- Identify peaks and changes in displacement.
- Click a position on the chart to jump to the corresponding animation frame.

### 3. Track Explorer

The Track Explorer displays the relationship between track duration and mean step displacement.

Each point in the scatterplot represents an individual cell track, with colors distinguishing the different cell lines.

Two visualization modes are available:

- **Scatter Mode:** Displays individual cell tracks and allows users to select a specific track.
- **Density Mode:** Provides an aggregated view of track concentrations, helping reduce visual clutter in areas with overlapping observations.

Selecting an individual track allows users to investigate its behavior within the spatial visualization.

![Track Explorer Density Mode](screenshots/density-mode.png)

### 4. Field of View Explorer

The Field of View Explorer displays the spatial positions of annotated cells within a selected field of view.

Users can observe how cell positions change over time and investigate individual cell tracks.

- Click **Play** to animate cell movement.
- Use the frame slider to navigate through individual frames.
- Adjust the playback speed using the speed dropdown.
- Select a track from the Track Explorer to follow an individual cell.
- Observe annotated cell centers and division events.

![Selected Cell Track](screenshots/selected-track.png)

## Design Process

CellScope was developed through multiple design iterations, beginning with initial visualization concepts and progressing toward a coordinated interactive dashboard.

Several visualization techniques were explored throughout development, including:

- Bar charts for comparing average cell movement.
- Line charts for examining movement over time.
- Scatterplots for investigating track duration and displacement.
- Histograms for examining movement distributions.
- Density visualizations for reducing overplotting.
- Spatial visualizations for exploring individual fields of view.

The final dashboard incorporates lessons learned from earlier prototypes, visualization limitations, and instructor feedback.

## Technologies Used

- HTML5
- CSS3
- JavaScript
- D3.js
- Python for data preprocessing
- CSV and JSON data formats
- Git and GitHub
- GitHub Pages

## Running the Project Locally

### Prerequisites

- Git
- Python 3
- A modern web browser

### Step 1: Clone the Repository

    git clone https://github.com/Arfrial/CPSC4030.git

### Step 2: Navigate to the Project Directory

    cd CPSC4030

### Step 3: Start a Local Web Server

    python -m http.server 8000

### Step 4: Open the Dashboard

Open a web browser and navigate to:

    http://localhost:8000

A local web server is recommended because the application loads external CSV and JSON files that may not load correctly when opening the HTML file directly.

Alternatively, the application can be accessed through the live GitHub Pages website without installing any software.

## Project Objectives

- Compare movement behavior across different cell lines.
- Identify patterns and changes in cell displacement over time.
- Explore relationships between track duration and movement.
- Reduce visual clutter through alternative visualization techniques.
- Investigate individual cell tracks and spatial movement.
- Provide an accessible and interactive interface for exploring cell tracking data.

## Project Demonstration

[Watch the project demonstration](https://www.loom.com/share/ffdc4373d7934082be7f854ec2708a3f)

## Team Members

- Anthony Frialde
- Life Rouby
- Devon Dominick

## Acknowledgments

This project was developed as part of CPSC 4030 – Data Visualization at Clemson University during the Fall 2026 semester.

The project applies visualization and interaction techniques introduced throughout the course to explore real-world cell tracking data.
