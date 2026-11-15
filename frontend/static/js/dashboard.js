
let disasterPieChart = null;
let monthlyBarChart = null;


// Display current date
function displayCurrentDate() {
    const dateElement = document.getElementById("currentDate");

    const today = new Date();

    dateElement.textContent = today.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric"
    });
}


// Safely create a table cell
function createCell(value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "N/A";
    return cell;
}


// Load recent disaster records
function displayRecentDisasters(records) {

    const tableBody = document.getElementById("recentDisasters");

    tableBody.replaceChildren();

    if (!records || records.length === 0) {

        const row = document.createElement("tr");
        const cell = createCell("No disaster records available.");

        cell.colSpan = 6;
        cell.className = "empty-message";

        row.appendChild(cell);
        tableBody.appendChild(row);

        return;
    }

    records.forEach(disaster => {

        const row = document.createElement("tr");

        row.appendChild(createCell(disaster.disaster_name));
        row.appendChild(createCell(disaster.disaster_type));
        row.appendChild(createCell(disaster.location));

        // Severity badge
        const severityCell = document.createElement("td");
        const severityBadge = document.createElement("span");

        severityBadge.className =
            "severity " +
            String(disaster.severity || "low").toLowerCase();

        severityBadge.textContent = disaster.severity;

        severityCell.appendChild(severityBadge);
        row.appendChild(severityCell);

        // Status badge
        const statusCell = document.createElement("td");
        const statusBadge = document.createElement("span");

        statusBadge.className =
            "status " +
            String(disaster.status || "active").toLowerCase();

        statusBadge.textContent = disaster.status;

        statusCell.appendChild(statusBadge);
        row.appendChild(statusCell);

        row.appendChild(createCell(disaster.reported_date));

        tableBody.appendChild(row);
    });
}


// Create disaster distribution pie chart
function createDisasterPieChart(disasterTypes) {

    const canvas = document.getElementById("disasterPieChart");

    if (disasterPieChart) {
        disasterPieChart.destroy();
    }

    disasterPieChart = new Chart(canvas, {

        type: "doughnut",

        data: {
            labels: disasterTypes.map(item => item.disaster_type),

            datasets: [{
                data: disasterTypes.map(item => item.total),

                backgroundColor: [
                    "#3b82f6",
                    "#f59e0b",
                    "#10b981",
                    "#ef4444",
                    "#8b5cf6",
                    "#06b6d4"
                ],

                borderWidth: 2,
                borderColor: "#ffffff"
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            plugins: {
                legend: {
                    position: "bottom"
                }
            }
        }
    });
}


// Create monthly disaster bar chart
function createMonthlyBarChart(monthlyData) {

    const canvas = document.getElementById("monthlyBarChart");

    if (monthlyBarChart) {
        monthlyBarChart.destroy();
    }

    const labels = monthlyData.map(item => {

        const parts = item.month.split("-");

        if (parts.length !== 2) {
            return item.month;
        }

        const date = new Date(
            Number(parts[0]),
            Number(parts[1]) - 1
        );

        return date.toLocaleDateString("en-IN", {
            month: "short",
            year: "numeric"
        });
    });

    monthlyBarChart = new Chart(canvas, {

        type: "bar",

        data: {
            labels: labels,

            datasets: [{
                label: "Disaster Incidents",

                data: monthlyData.map(item => item.total),

                backgroundColor: "#3b82f6",

                borderRadius: 7,

                maxBarThickness: 45
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            scales: {
                y: {
                    beginAtZero: true,

                    ticks: {
                        precision: 0
                    }
                }
            },

            plugins: {
                legend: {
                    display: false
                }
            }
        }
    });
}


// Load dashboard information from Flask backend
async function loadDashboardData() {

    try {

        const response = await fetch("/api/dashboard");

        if (response.status === 401 ||
            response.status === 302 ||
            response.redirected) {

            window.location.href = "/login";
            return;
        }

        if (!response.ok) {
            throw new Error("Unable to load dashboard data.");
        }

        const data = await response.json();

        // Update statistics cards
        document.getElementById("totalDisasters").textContent =
            data.total_disasters;

        document.getElementById("activeDisasters").textContent =
            data.active_disasters;

        document.getElementById("resolvedDisasters").textContent =
            data.resolved_disasters;

        document.getElementById("totalLocations").textContent =
            data.total_locations;

        // Update charts
        if (typeof Chart === "undefined") {
            throw new Error("Chart.js could not be loaded.");
        }

        createDisasterPieChart(data.disaster_types);

        createMonthlyBarChart(data.monthly_data);

        // Update recent disaster records
        displayRecentDisasters(data.recent_disasters);

    }

    catch (error) {

        console.error("Dashboard error:", error);

        const tableBody = document.getElementById("recentDisasters");

        const row = document.createElement("tr");
        const cell = createCell(error.message);

        cell.colSpan = 6;
        cell.className = "empty-message";

        row.appendChild(cell);
        tableBody.replaceChildren(row);
    }
}


// Start dashboard
document.addEventListener("DOMContentLoaded", function () {

    displayCurrentDate();

    loadDashboardData();

});
