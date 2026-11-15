
const locationForm = document.getElementById("locationForm");
const locationsTableBody = document.getElementById("locationsTableBody");
const searchInput = document.getElementById("searchInput");

const totalLocations = document.getElementById("totalLocations");
const totalPopulation = document.getElementById("totalPopulation");
const totalCapacity = document.getElementById("totalCapacity");
const totalAvailable = document.getElementById("totalAvailable");

const submitButton = document.getElementById("submitButton");
const cancelButton = document.getElementById("cancelButton");
const formTitle = document.getElementById("formTitle");
const notification = document.getElementById("notification");
const recordCount = document.getElementById("recordCount");

let locations = [];
let editingLocationId = null;
let notificationTimeout = null;


function showNotification(message, type = "success") {
    notification.textContent = message;
    notification.className = `notification show ${type}`;

    clearTimeout(notificationTimeout);

    notificationTimeout = setTimeout(() => {
        notification.className = "notification";
    }, 3000);
}


async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    if (response.status === 401) {
        window.location.href = "/login";
        throw new Error("Your session has expired. Please log in again.");
    }

    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.message || "Something went wrong.");
    }

    return result;
}


function getFormData() {
    return {
        location_name: document.getElementById("locationName").value.trim(),
        district: document.getElementById("district").value.trim(),
        state: document.getElementById("state").value.trim(),
        affected_population: Number(
            document.getElementById("affectedPopulation").value
        ),
        shelter_capacity: Number(
            document.getElementById("shelterCapacity").value
        ),
        shelter_available: Number(
            document.getElementById("shelterAvailable").value
        ),
        reported_date: document.getElementById("reportedDate").value
    };
}


function resetForm() {
    locationForm.reset();

    document.getElementById("affectedPopulation").value = 0;
    document.getElementById("shelterCapacity").value = 0;
    document.getElementById("shelterAvailable").value = 0;
    document.getElementById("reportedDate").value =
        new Date().toLocaleDateString("en-CA");

    editingLocationId = null;
    formTitle.textContent = "Add Affected Location";
    submitButton.textContent = "+ Add Location";
    cancelButton.hidden = true;
}


function createCell(value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "";
    return cell;
}


function renderLocations() {
    const searchTerm = searchInput.value.trim().toLowerCase();

    const filteredLocations = locations.filter(location => {
        const searchableText = [
            location.location_name,
            location.district,
            location.state
        ].join(" ").toLowerCase();

        return searchableText.includes(searchTerm);
    });

    locationsTableBody.replaceChildren();

    if (filteredLocations.length === 0) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 7;
        cell.className = "empty-cell";
        cell.textContent = locations.length === 0
            ? "No locations have been registered yet."
            : "No matching locations found.";

        row.appendChild(cell);
        locationsTableBody.appendChild(row);
    } else {
        filteredLocations.forEach(location => {
            const row = document.createElement("tr");

            row.appendChild(createCell(location.location_name));
            row.appendChild(
                createCell(`${location.district}, ${location.state}`)
            );
            row.appendChild(
                createCell(Number(location.affected_population).toLocaleString())
            );
            row.appendChild(
                createCell(Number(location.shelter_capacity).toLocaleString())
            );
            row.appendChild(
                createCell(Number(location.shelter_available).toLocaleString())
            );
            row.appendChild(createCell(location.reported_date));

            const actionCell = document.createElement("td");
            const actionGroup = document.createElement("div");
            actionGroup.className = "action-group";

            const editButton = document.createElement("button");
            editButton.type = "button";
            editButton.className = "action-btn edit-btn";
            editButton.textContent = "Edit";
            editButton.addEventListener("click", () => {
                editLocation(location.id);
            });

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "action-btn delete-btn";
            deleteButton.textContent = "Delete";
            deleteButton.addEventListener("click", () => {
                deleteLocation(location.id);
            });

            actionGroup.append(editButton, deleteButton);
            actionCell.appendChild(actionGroup);
            row.appendChild(actionCell);

            locationsTableBody.appendChild(row);
        });
    }

    recordCount.textContent =
        `${filteredLocations.length} of ${locations.length} locations`;
}


function updateStatistics() {
    const population = locations.reduce(
        (sum, item) => sum + Number(item.affected_population || 0),
        0
    );

    const capacity = locations.reduce(
        (sum, item) => sum + Number(item.shelter_capacity || 0),
        0
    );

    const available = locations.reduce(
        (sum, item) => sum + Number(item.shelter_available || 0),
        0
    );

    totalLocations.textContent = locations.length.toLocaleString();
    totalPopulation.textContent = population.toLocaleString();
    totalCapacity.textContent = capacity.toLocaleString();
    totalAvailable.textContent = available.toLocaleString();
}


async function loadLocations() {
    try {
        locations = await apiRequest("/api/locations");
        updateStatistics();
        renderLocations();
    } catch (error) {
        showNotification(error.message, "error");
        locationsTableBody.replaceChildren();

        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 7;
        cell.className = "empty-cell";
        cell.textContent = "Unable to load location records.";

        row.appendChild(cell);
        locationsTableBody.appendChild(row);
    }
}


async function addOrUpdateLocation(event) {
    event.preventDefault();

    const data = getFormData();

    if (
        !data.location_name ||
        !data.district ||
        !data.state ||
        !data.reported_date
    ) {
        showNotification("Please fill in all required fields.", "error");
        return;
    }

    if (
        !Number.isInteger(data.affected_population) ||
        !Number.isInteger(data.shelter_capacity) ||
        !Number.isInteger(data.shelter_available) ||
        data.affected_population < 0 ||
        data.shelter_capacity < 0 ||
        data.shelter_available < 0
    ) {
        showNotification("Enter valid non-negative whole numbers.", "error");
        return;
    }

    if (data.shelter_available > data.shelter_capacity) {
        showNotification(
            "Available spaces cannot exceed total shelter capacity.",
            "error"
        );
        return;
    }

    const isEditing = editingLocationId !== null;
    const url = isEditing
        ? `/api/locations/${editingLocationId}`
        : "/api/locations";

    try {
        submitButton.disabled = true;

        const result = await apiRequest(url, {
            method: isEditing ? "PUT" : "POST",
            body: JSON.stringify(data)
        });

        showNotification(result.message);
        resetForm();
        await loadLocations();
    } catch (error) {
        showNotification(error.message, "error");
    } finally {
        submitButton.disabled = false;
    }
}


function editLocation(locationId) {
    const location = locations.find(
        item => Number(item.id) === Number(locationId)
    );

    if (!location) {
        showNotification("Location record not found.", "error");
        return;
    }

    editingLocationId = locationId;

    document.getElementById("locationName").value =
        location.location_name;

    document.getElementById("district").value =
        location.district;

    document.getElementById("state").value =
        location.state;

    document.getElementById("affectedPopulation").value =
        location.affected_population;

    document.getElementById("shelterCapacity").value =
        location.shelter_capacity;

    document.getElementById("shelterAvailable").value =
        location.shelter_available;

    document.getElementById("reportedDate").value =
        location.reported_date;

    formTitle.textContent = "Edit Affected Location";
    submitButton.textContent = "Update Location";
    cancelButton.hidden = false;

    document.getElementById("locationName").focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
}


async function deleteLocation(locationId) {
    const confirmed = window.confirm(
        "Are you sure you want to delete this location record?"
    );

    if (!confirmed) {
        return;
    }

    try {
        const result = await apiRequest(`/api/locations/${locationId}`, {
            method: "DELETE"
        });

        if (Number(editingLocationId) === Number(locationId)) {
            resetForm();
        }

        showNotification(result.message);
        await loadLocations();
    } catch (error) {
        showNotification(error.message, "error");
    }
}


locationForm.addEventListener("submit", addOrUpdateLocation);

cancelButton.addEventListener("click", () => {
    resetForm();
});

searchInput.addEventListener("input", renderLocations);


document.addEventListener("DOMContentLoaded", () => {
    resetForm();
    loadLocations();
});
