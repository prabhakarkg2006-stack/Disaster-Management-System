
const totalDisasters = document.getElementById("totalDisasters");
const activeDisasters = document.getElementById("activeDisasters");
const totalLocations = document.getElementById("totalLocations");
const affectedPopulation = document.getElementById("affectedPopulation");
const shelterCapacity = document.getElementById("shelterCapacity");
const shelterAvailable = document.getElementById("shelterAvailable");

const typeStatistics = document.getElementById("typeStatistics");
const severityStatistics = document.getElementById("severityStatistics");

const disasterReportBody = document.getElementById("disasterReportBody");
const locationReportBody = document.getElementById("locationReportBody");
const historyTableBody = document.getElementById("historyTableBody");
const actionFilter = document.getElementById("actionFilter");
const reportNotification = document.getElementById("reportNotification");

let notificationTimeout;


async function apiRequest(url) {
    const response = await fetch(url);

    if (response.status === 401) {
        window.location.href = "/login";
        throw new Error("Your session has expired. Please log in again.");
    }

    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.message || "Unable to load information.");
    }

    return result;
}


function showNotification(message) {
    reportNotification.textContent = message;
    reportNotification.classList.add("show");

    clearTimeout(notificationTimeout);

    notificationTimeout = setTimeout(() => {
        reportNotification.classList.remove("show");
    }, 3000);
}


function createCell(value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "";
    return cell;
}


function showEmptyRow(tableBody, columnCount, message) {
    tableBody.replaceChildren();

    const row = document.createElement("tr");
    const cell = document.createElement("td");

    cell.colSpan = columnCount;
    cell.className = "empty-cell";
    cell.textContent = message;

    row.appendChild(cell);
    tableBody.appendChild(row);
}


function renderStatistics(container, records, labelField) {
    container.replaceChildren();

    if (records.length === 0) {
        container.textContent = "No records available.";
        return;
    }

    const maximum = Math.max(
        ...records.map(item => Number(item.total)),
        1
    );

    records.forEach(item => {
        const line = document.createElement("div");
        line.className = "stat-line";

        const top = document.createElement("div");
        top.className = "stat-line-top";

        const label = document.createElement("span");
        label.textContent = item[labelField];

        const value = document.createElement("strong");
        value.textContent = item.total;

        top.append(label, value);

        const track = document.createElement("div");
        track.className = "stat-track";

        const fill = document.createElement("div");
        fill.className = "stat-fill";
        fill.style.width =
            `${(Number(item.total) / maximum) * 100}%`;

        track.appendChild(fill);
        line.append(top, track);
        container.appendChild(line);
    });
}


function renderDisasterRecords(records) {
    disasterReportBody.replaceChildren();

    if (records.length === 0) {
        showEmptyRow(
            disasterReportBody,
            6,
            "No disaster records available."
        );
        return;
    }

    records.forEach(item => {
        const row = document.createElement("tr");

        row.appendChild(createCell(item.disaster_name));
        row.appendChild(createCell(item.disaster_type));
        row.appendChild(createCell(item.location));
        row.appendChild(createCell(item.severity));
        row.appendChild(createCell(item.status));
        row.appendChild(createCell(item.reported_date));

        disasterReportBody.appendChild(row);
    });
}


function renderLocationRecords(records) {
    locationReportBody.replaceChildren();

    if (records.length === 0) {
        showEmptyRow(
            locationReportBody,
            6,
            "No affected location records available."
        );
        return;
    }

    records.forEach(item => {
        const row = document.createElement("tr");

        row.appendChild(createCell(item.location_name));
        row.appendChild(createCell(item.district));
        row.appendChild(createCell(item.state));

        row.appendChild(
            createCell(Number(item.affected_population).toLocaleString())
        );

        row.appendChild(
            createCell(Number(item.shelter_capacity).toLocaleString())
        );

        row.appendChild(
            createCell(Number(item.shelter_available).toLocaleString())
        );

        locationReportBody.appendChild(row);
    });
}


function renderHistory(records) {
    historyTableBody.replaceChildren();

    if (records.length === 0) {
        showEmptyRow(
            historyTableBody,
            5,
            "No activity history available."
        );
        return;
    }

    records.forEach(item => {
        const row = document.createElement("tr");

        row.appendChild(createCell(item.username));
        row.appendChild(createCell(item.action));
        row.appendChild(createCell(item.module));
        row.appendChild(createCell(item.details));
        row.appendChild(createCell(item.activity_time));

        historyTableBody.appendChild(row);
    });
}


async function loadReports() {
    try {
        const data = await apiRequest("/api/reports");
        const summary = data.summary;

        totalDisasters.textContent =
            Number(summary.total_disasters).toLocaleString();

        activeDisasters.textContent =
            Number(summary.active_disasters).toLocaleString();

        totalLocations.textContent =
            Number(summary.total_locations).toLocaleString();

        affectedPopulation.textContent =
            Number(summary.affected_population).toLocaleString();

        shelterCapacity.textContent =
            Number(summary.shelter_capacity).toLocaleString();

        shelterAvailable.textContent =
            Number(summary.shelter_available).toLocaleString();

        renderStatistics(
            typeStatistics,
            data.by_type,
            "disaster_type"
        );

        renderStatistics(
            severityStatistics,
            data.by_severity,
            "severity"
        );

        renderDisasterRecords(data.disasters);
        renderLocationRecords(data.locations);

    } catch (error) {
        showNotification(error.message);

        showEmptyRow(disasterReportBody, 6, "Unable to load reports.");
        showEmptyRow(locationReportBody, 6, "Unable to load location reports.");
    }
}


async function loadHistory() {
    try {
        const action = actionFilter.value;
        const url = action
            ? `/api/history?action=${encodeURIComponent(action)}`
            : "/api/history";

        const records = await apiRequest(url);
        renderHistory(records);

    } catch (error) {
        showNotification(error.message);
        showEmptyRow(historyTableBody, 5, "Unable to load activity history.");
    }
}


actionFilter.addEventListener("change", loadHistory);


document.addEventListener("DOMContentLoaded", () => {
    loadReports();
    loadHistory();
});
