
const API_URL = "/api/disasters";

let disasterRecords = [];
let editingDisasterId = null;

const disasterForm = document.getElementById("disasterForm");
const disasterTable = document.getElementById("disasterTable");
const notification = document.getElementById("notification");
const saveButton = document.getElementById("saveButton");
const cancelButton = document.getElementById("cancelButton");

function showNotification(message, type = "success") {
    notification.textContent = message;
    notification.className = "notification " + type;

    setTimeout(() => {
        notification.className = "notification";
        notification.textContent = "";
    }, 4000);
}

function setDefaultDate() {
    const today = new Date();

    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    document.getElementById("reportedDate").value =
        `${year}-${month}-${day}`;
}

function getFormData() {
    return {
        disaster_name: document.getElementById("disasterName").value.trim(),
        disaster_type: document.getElementById("disasterType").value,
        location: document.getElementById("location").value.trim(),
        severity: document.getElementById("severity").value,
        status: document.getElementById("status").value,
        reported_date: document.getElementById("reportedDate").value,
        description: document.getElementById("description").value.trim()
    };
}

function updateSummary() {
    document.getElementById("totalCount").textContent =
        disasterRecords.length;

    document.getElementById("activeCount").textContent =
        disasterRecords.filter(record => record.status === "Active").length;

    document.getElementById("resolvedCount").textContent =
        disasterRecords.filter(record => record.status === "Resolved").length;
}

function createCell(value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "N/A";
    return cell;
}

function createBadge(value, className) {
    const badge = document.createElement("span");
    badge.className = className + " " + String(value || "").toLowerCase();
    badge.textContent = value || "N/A";
    return badge;
}

function displayDisasters(records) {
    disasterTable.replaceChildren();

    if (records.length === 0) {
        const row = document.createElement("tr");
        const cell = createCell("No disaster records found.");

        cell.colSpan = 8;
        cell.className = "empty-message";

        row.appendChild(cell);
        disasterTable.appendChild(row);
        return;
    }

    records.forEach(record => {
        const row = document.createElement("tr");

        row.appendChild(createCell(record.id));
        row.appendChild(createCell(record.disaster_name));
        row.appendChild(createCell(record.disaster_type));
        row.appendChild(createCell(record.location));

        const severityCell = document.createElement("td");
        severityCell.appendChild(
            createBadge(record.severity, "severity")
        );
        row.appendChild(severityCell);

        const statusCell = document.createElement("td");
        statusCell.appendChild(
            createBadge(record.status, "status")
        );
        row.appendChild(statusCell);

        row.appendChild(createCell(record.reported_date));

        const actionCell = document.createElement("td");

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "edit-button";
        editButton.textContent = "Edit";
        editButton.addEventListener("click", () => {
            editDisaster(record.id);
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "delete-button";
        deleteButton.textContent = "Delete";
        deleteButton.addEventListener("click", () => {
            deleteDisaster(record.id);
        });

        actionCell.appendChild(editButton);
        actionCell.appendChild(deleteButton);
        row.appendChild(actionCell);

        disasterTable.appendChild(row);
    });
}

function applyFilters() {
    const searchText = document.getElementById("searchInput")
        .value.trim().toLowerCase();

    const selectedType = document.getElementById("typeFilter").value;
    const selectedStatus = document.getElementById("statusFilter").value;

    const filteredRecords = disasterRecords.filter(record => {
        const matchesSearch =
            (record.disaster_name || "").toLowerCase().includes(searchText) ||
            (record.location || "").toLowerCase().includes(searchText);

        const matchesType =
            !selectedType || record.disaster_type === selectedType;

        const matchesStatus =
            !selectedStatus || record.status === selectedStatus;

        return matchesSearch && matchesType && matchesStatus;
    });

    displayDisasters(filteredRecords);
}

async function loadDisasters() {
    try {
        const response = await fetch(API_URL, {
            headers: { "Accept": "application/json" }
        });

        if (response.status === 401) {
            window.location.href = "/login";
            return;
        }

        if (!response.ok) {
            throw new Error(`Server error: ${response.status}`);
        }

        const data = await response.json();

        // Backend returns a direct JSON array.
        if (!Array.isArray(data)) {
            throw new Error("Unexpected API response format.");
        }

        disasterRecords = data;

        updateSummary();
        applyFilters();

    } catch (error) {
        console.error("Load error:", error);

        disasterTable.innerHTML = `
            <tr>
                <td colspan="8" class="empty-message">
                    Unable to load disaster records. Please refresh the page.
                </td>
            </tr>
        `;

        showNotification(error.message, "error");
    }
}

function resetForm() {
    disasterForm.reset();
    editingDisasterId = null;

    document.getElementById("formTitle").textContent =
        "Add New Disaster";

    saveButton.textContent = "+ Add Disaster";
    cancelButton.hidden = true;

    setDefaultDate();
}

disasterForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const formData = getFormData();
    const isEditing = editingDisasterId !== null;

    const url = isEditing
        ? `${API_URL}/${editingDisasterId}`
        : API_URL;

    const method = isEditing ? "PUT" : "POST";

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
        const response = await fetch(url, {
            method,
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(formData)
        });

        if (response.status === 401) {
            window.location.href = "/login";
            return;
        }

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Unable to save record.");
        }

        showNotification(data.message || "Record saved successfully.");

        resetForm();
        await loadDisasters();

    } catch (error) {
        console.error("Save error:", error);
        showNotification(error.message, "error");

    } finally {
        saveButton.disabled = false;
        saveButton.textContent = editingDisasterId === null
            ? "+ Add Disaster"
            : "Update Disaster";
    }
});

function editDisaster(id) {
    const record = disasterRecords.find(item => item.id === id);

    if (!record) {
        showNotification("Disaster record not found.", "error");
        return;
    }

    editingDisasterId = id;

    document.getElementById("disasterName").value =
        record.disaster_name || "";

    document.getElementById("disasterType").value =
        record.disaster_type || "";

    document.getElementById("location").value =
        record.location || "";

    document.getElementById("severity").value =
        record.severity || "";

    document.getElementById("status").value =
        record.status || "Active";

    document.getElementById("reportedDate").value =
        record.reported_date || "";

    document.getElementById("description").value =
        record.description || "";

    document.getElementById("formTitle").textContent =
        "Edit Disaster Record";

    saveButton.textContent = "Update Disaster";
    cancelButton.hidden = false;

    document.querySelector(".form-section").scrollIntoView({
        behavior: "smooth"
    });
}

async function deleteDisaster(id) {
    if (!confirm("Are you sure you want to delete this disaster record?")) {
        return;
    }

    try {
        const response = await fetch(`${API_URL}/${id}`, {
            method: "DELETE"
        });

        if (response.status === 401) {
            window.location.href = "/login";
            return;
        }

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Unable to delete record.");
        }

        if (editingDisasterId === id) {
            resetForm();
        }

        showNotification(data.message || "Record deleted successfully.");
        await loadDisasters();

    } catch (error) {
        console.error("Delete error:", error);
        showNotification(error.message, "error");
    }
}

cancelButton.addEventListener("click", resetForm);

document.getElementById("searchInput")
    .addEventListener("input", applyFilters);

document.getElementById("typeFilter")
    .addEventListener("change", applyFilters);

document.getElementById("statusFilter")
    .addEventListener("change", applyFilters);

document.addEventListener("DOMContentLoaded", function() {
    setDefaultDate();
    loadDisasters();
});
