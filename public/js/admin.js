/**
 * DriveEase Admin Controller
 * Manages stats charts, inventory CRUD, active rental returns, history tables, and customer messages
 */

let revenueChartInstance = null;
let typeChartInstance = null;
let inventoryListCache = [];
let customersListCache = [];

document.addEventListener('DOMContentLoaded', () => {
    if (!document.getElementById('inventoryList')) return;

    refreshDashboard();

    document.getElementById('searchInventory').addEventListener('input', filterInventoryTable);
    document.getElementById('filterInventoryStatus').addEventListener('change', filterInventoryTable);
    document.getElementById('inventoryList').addEventListener('click', event => {
        const button = event.target.closest('.toggle-listing-btn');
        if (!button) return;
        toggleVehicleListing(button.dataset.vehicleId, button.dataset.isListed === 'true');
    });
    document.getElementById('searchCustomers').addEventListener('input', filterCustomersTable);
    document.getElementById('searchHistory').addEventListener('input', loadHistoryTable);
    document.getElementById('filterHistoryStatus').addEventListener('change', loadHistoryTable);
    document.querySelectorAll('.dashboard-kpi').forEach(card => {
        card.addEventListener('click', event => {
            event.preventDefault();
            const tab = document.getElementById(card.dataset.dashboardTab);
            bootstrap.Tab.getOrCreateInstance(tab).show();

            if (card.dataset.dashboardTab === 'fleet-tab') {
                document.getElementById('searchInventory').value = '';
                document.getElementById('filterInventoryStatus').value = card.dataset.vehicleStatus || '';
                filterInventoryTable();
            }

            document.getElementById('adminHub').scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });
    document.getElementById('customersList').addEventListener('click', event => {
        const button = event.target.closest('.customer-rental-history-btn');
        if (!button) return;

        document.getElementById('searchHistory').value = button.dataset.customerEmail;
        document.getElementById('filterHistoryStatus').value = '';
        bootstrap.Tab.getOrCreateInstance(document.getElementById('history-tab')).show();
        loadHistoryTable();
    });

    document.getElementById('addVehicleForm').addEventListener('submit', handleAddVehicle);
    document.getElementById('editVehicleForm').addEventListener('submit', handleUpdateVehicle);

    const tabEl = document.querySelectorAll('button[data-bs-toggle="tab"]');
    tabEl.forEach(tab => {
        tab.addEventListener('shown.bs.tab', () => {
            if (revenueChartInstance && typeChartInstance) {
                revenueChartInstance.resize();
                typeChartInstance.resize();
            }
        });
    });
});

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function showToast(message, variant = 'success') {
    const container = document.getElementById('adminToastContainer');
    if (!container) {
        alert(message);
        return;
    }

    const bgClass = variant === 'danger' ? 'text-bg-danger' : variant === 'warning' ? 'text-bg-warning' : 'text-bg-success';
    const toastEl = document.createElement('div');
    toastEl.className = `toast align-items-center ${bgClass} border-0`;
    toastEl.setAttribute('role', 'alert');
    toastEl.innerHTML = `
        <div class="d-flex">
            <div class="toast-body">${escapeHtml(message)}</div>
            <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
        </div>`;

    container.appendChild(toastEl);
    const toast = new bootstrap.Toast(toastEl, { delay: 3500 });
    toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
    toast.show();
}

async function adminFetch(url, options = {}) {
    const res = await fetch(url, options);
    if (res.status === 401) {
        window.location.href = '/admin-login.html';
        throw new Error('Authentication required');
    }
    const data = await res.json();
    if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
}

/**
 * Orchestrates complete dashboard re-reads
 */
function refreshDashboard() {
    loadKPIStats();
    loadChartsData();
    loadInventoryTable();
    loadActiveRentalsTable();
    loadCustomersTable();
    loadHistoryTable();
    loadMessagesTable();
}

// ==========================================
// 1. KPI COUNTERS LOGIC
// ==========================================
function loadKPIStats() {
    adminFetch('/api/dashboard/stats')
        .then(stats => {
            document.getElementById('statTotalVehicles').textContent = stats.total_vehicles ?? 0;
            document.getElementById('statAvailableVehicles').textContent = stats.available_vehicles ?? 0;
            document.getElementById('statRentedVehicles').textContent = stats.rented_vehicles ?? 0;
            document.getElementById('statTotalCustomers').textContent = stats.total_customers ?? 0;
            document.getElementById('statTotalRevenue').textContent = Number(stats.total_revenue || 0).toFixed(2);

            const unreadBadge = document.getElementById('unreadMessagesBadge');
            if (unreadBadge) {
                const count = Number(stats.unread_messages || 0);
                unreadBadge.textContent = count;
                unreadBadge.classList.toggle('d-none', count === 0);
            }
        })
        .catch(err => console.error("Error reading dashboard stats:", err));
}

// ==========================================
// 2. ANALYTICS CHARTS LOGIC
// ==========================================
function loadChartsData() {
    // 2a. Monthly Revenue Chart (Line)
    adminFetch('/api/dashboard/revenue-chart')
        .then(data => {
            const labels = data.map(item => item.month);
            const amounts = data.map(item => item.amount);

            const isDark = document.documentElement.getAttribute('data-bs-theme') === 'dark';
            const gridColor = isDark ? '#334155' : '#e2e8f0';
            const labelColor = isDark ? '#94a3b8' : '#64748b';

            const ctx = document.getElementById('revenueChart').getContext('2d');

            if (revenueChartInstance) {
                revenueChartInstance.destroy();
            }

            revenueChartInstance = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: labels.length > 0 ? labels : ['No Data'],
                    datasets: [{
                        label: 'Gross Profit (\u20B9)',
                        data: amounts.length > 0 ? amounts : [0],
                        borderColor: '#2563eb',
                        backgroundColor: 'rgba(37, 99, 235, 0.1)',
                        borderWidth: 3,
                        fill: true,
                        tension: 0.35,
                        pointBackgroundColor: '#2563eb'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false }
                    },
                    scales: {
                        y: {
                            grid: { color: gridColor },
                            ticks: { color: labelColor, callback: val => '\u20B9' + val }
                        },
                        x: {
                            grid: { display: false },
                            ticks: { color: labelColor }
                        }
                    }
                }
            });
        })
        .catch(err => console.error("Error reading chart records:", err));

    // 2b. Vehicle Type Distribution Chart (Doughnut)
    adminFetch('/api/dashboard/type-stats')
        .then(data => {
            const labels = data.map(item => item.type);
            const counts = data.map(item => item.count);

            const isDark = document.documentElement.getAttribute('data-bs-theme') === 'dark';
            const labelColor = isDark ? '#94a3b8' : '#64748b';

            const ctx = document.getElementById('typeChart').getContext('2d');

            if (typeChartInstance) {
                typeChartInstance.destroy();
            }

            typeChartInstance = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: labels.length > 0 ? labels : ['Empty'],
                    datasets: [{
                        data: counts.length > 0 ? counts : [0],
                        backgroundColor: ['#2563eb', '#16a34a', '#ca8a04', '#0891b2'],
                        borderWidth: 0
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            position: 'bottom',
                            labels: { color: labelColor, padding: 15, font: { family: 'Outfit', size: 12 } }
                        }
                    },
                    cutout: '65%'
                }
            });
        })
        .catch(err => console.error("Error reading pie ratios:", err));
}

// ==========================================
// 3. VEHICLE INVENTORY CRUD LOGIC
// ==========================================
function loadInventoryTable() {
    adminFetch('/api/vehicles?include_unlisted=true')
        .then(vehicles => {
            inventoryListCache = Array.isArray(vehicles) ? vehicles : [];
            filterInventoryTable();
        })
        .catch(err => console.error("Error fetching inventory list:", err));
}

function renderInventory(vehicles) {
    const list = document.getElementById('inventoryList');
    list.innerHTML = '';

    if (vehicles.length === 0) {
        list.innerHTML = `<tr><td colspan="8" class="text-center text-muted py-4">No vehicles found in registry.</td></tr>`;
        return;
    }

    vehicles.forEach(v => {
        const isListed = Number(v.is_listed) !== 0;
        const statusBadge = v.status !== 'Available'
            ? `<span class="badge bg-warning-light text-warning rounded-pill px-2.5 py-1 text-xs">Rented</span>`
            : isListed
                ? `<span class="badge bg-success-light text-success rounded-pill px-2.5 py-1 text-xs">Available</span>`
                : `<span class="badge bg-light text-secondary rounded-pill px-2.5 py-1 text-xs">Bookings Paused</span>`;
        const listingButton = isListed
            ? `<button type="button" class="btn btn-outline-warning btn-sm rounded-pill px-2 py-1 text-xs toggle-listing-btn" data-vehicle-id="${escapeHtml(v.vehicle_id)}" data-is-listed="true" aria-label="Pause bookings for ${escapeHtml(v.name)}">Pause bookings</button>`
            : `<button type="button" class="btn btn-outline-success btn-sm rounded-pill px-2 py-1 text-xs toggle-listing-btn" data-vehicle-id="${escapeHtml(v.vehicle_id)}" data-is-listed="false" aria-label="Enable bookings for ${escapeHtml(v.name)}">Enable bookings</button>`;

        list.innerHTML += `
        <tr>
            <td class="fw-bold text-xs">${escapeHtml(v.vehicle_id)}</td>
            <td>
                <div class="d-flex align-items-center">
                    <img src="${escapeHtml(v.image)}" alt="${escapeHtml(v.name)}" class="rounded me-3 bg-light" style="width: 45px; height: 35px; object-fit: contain;" onerror="this.src='/uploads/default_vehicle.jpg'">
                    <div>
                        <h6 class="mb-0 fw-bold font-outfit text-sm">${escapeHtml(v.name)}</h6>
                        <span class="text-muted text-xs">${escapeHtml(v.brand)}</span>
                    </div>
                </div>
            </td>
            <td><span class="text-sm">${escapeHtml(v.type)}</span></td>
            <td><span class="text-xs text-muted">${escapeHtml(v.transmission)} | ${escapeHtml(v.fuel_type)} | ${Number(v.seats)} Seats</span></td>
            <td class="fw-bold text-primary text-sm">\u20B9${Number(v.rent_per_day).toFixed(2)}</td>
            <td>${statusBadge}</td>
            <td><span class="badge ${isListed ? 'bg-primary-light text-primary' : 'bg-light text-secondary'} rounded-pill px-2.5 py-1 text-xs">${isListed ? 'Listed' : 'Paused'}</span></td>
            <td class="text-end">
                <div class="d-flex justify-content-end gap-2">
                    ${listingButton}
                    <button class="btn btn-outline-warning btn-xs rounded-circle" style="width: 32px; height: 32px; padding:0; display: inline-flex; align-items:center; justify-content:center;" onclick="openEditModal('${escapeHtml(v.vehicle_id)}')" title="Edit">
                        <i class="fa-solid fa-pen text-xs"></i>
                    </button>
                    <button class="btn btn-outline-danger btn-xs rounded-circle" style="width: 32px; height: 32px; padding:0; display: inline-flex; align-items:center; justify-content:center;" onclick="deleteVehicle('${escapeHtml(v.vehicle_id)}')" title="Delete">
                        <i class="fa-solid fa-trash-can text-xs"></i>
                    </button>
                </div>
            </td>
        </tr>`;
    });
}

function filterInventoryTable() {
    const searchVal = document.getElementById('searchInventory').value.toLowerCase().trim();
    const statusVal = document.getElementById('filterInventoryStatus').value;
    if (searchVal === '' && statusVal === '') {
        renderInventory(inventoryListCache);
        return;
    }
    const filtered = inventoryListCache.filter(v =>
        (statusVal === '' ||
            (statusVal === 'Paused' ? Number(v.is_listed) === 0 && v.status === 'Available' :
                statusVal === 'Available' ? v.status === 'Available' && Number(v.is_listed) !== 0 :
                    v.status === statusVal)) &&
        (searchVal === '' ||
            v.vehicle_id.toLowerCase().includes(searchVal) ||
            v.name.toLowerCase().includes(searchVal) ||
            v.brand.toLowerCase().includes(searchVal) ||
            v.type.toLowerCase().includes(searchVal))
    );
    renderInventory(filtered);
}

function toggleVehicleListing(vehicleId, isListed) {
    adminFetch(`/api/vehicles/${encodeURIComponent(vehicleId)}/listing`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_listed: !isListed })
    })
        .then(data => {
            showToast(data.message || 'Vehicle booking access updated.');
            refreshDashboard();
        })
        .catch(err => {
            console.error('Failed to update vehicle booking access:', err);
            showToast(err.message, 'danger');
        });
}

function loadCustomersTable() {
    adminFetch('/api/customers')
        .then(customers => {
            customersListCache = Array.isArray(customers) ? customers : [];
            filterCustomersTable();
        })
        .catch(err => {
            console.error('Error fetching customer list:', err);
            document.getElementById('customersList').innerHTML =
                `<tr><td colspan="7" class="text-center text-danger py-4">Failed to load customers: ${escapeHtml(err.message)}</td></tr>`;
        });
}

function filterCustomersTable() {
    const searchVal = document.getElementById('searchCustomers').value.toLowerCase().trim();
    const customers = searchVal
        ? customersListCache.filter(customer =>
            [customer.name, customer.phone, customer.email]
                .some(value => String(value || '').toLowerCase().includes(searchVal)))
        : customersListCache;
    renderCustomers(customers);
}

function renderCustomers(customers) {
    const list = document.getElementById('customersList');
    list.innerHTML = '';

    if (customers.length === 0) {
        list.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">No customer records found.</td></tr>`;
        return;
    }

    customers.forEach(customer => {
        const phoneHref = String(customer.phone || '').replace(/[^\d+]/g, '');
        list.innerHTML += `
        <tr>
            <td class="fw-bold text-xs">#${customer.customer_id}</td>
            <td class="fw-semibold">${escapeHtml(customer.name)}</td>
            <td><a href="tel:${phoneHref}" class="text-decoration-none">${escapeHtml(customer.phone)}</a></td>
            <td><a href="mailto:${escapeHtml(customer.email)}" class="text-decoration-none">${escapeHtml(customer.email)}</a></td>
            <td>${Number(customer.rental_count) || 0}</td>
            <td class="text-muted text-sm">${escapeHtml(customer.latest_pickup || '-')}</td>
            <td class="text-end">
                <button type="button" class="btn btn-outline-primary btn-sm rounded-pill customer-rental-history-btn" data-customer-email="${escapeHtml(customer.email)}">
                    View rentals
                </button>
            </td>
        </tr>`;
    });
}

// CREATE Vehicle
function handleAddVehicle(e) {
    e.preventDefault();
    const form = document.getElementById('addVehicleForm');
    const formData = new FormData(form);

    adminFetch('/api/vehicles', {
        method: 'POST',
        body: formData
    })
    .then(data => {
        const modalEl = document.getElementById('addVehicleModal');
        const modal = bootstrap.Modal.getInstance(modalEl);
        if (modal) modal.hide();
        form.reset();

        showToast(data.message || "Vehicle added successfully!");
        refreshDashboard();
    })
    .catch(err => {
        console.error("Error saving vehicle:", err);
        showToast("Error adding vehicle: " + err.message, 'danger');
    });
}

// Open EDIT vehicle details modal
function openEditModal(vehicleId) {
    adminFetch(`/api/vehicles/${encodeURIComponent(vehicleId)}`)
        .then(v => {
            document.getElementById('editVehicleId').value = v.vehicle_id;
            document.getElementById('editName').value = v.name;
            document.getElementById('editType').value = v.type;
            document.getElementById('editBrand').value = v.brand;
            document.getElementById('editModel').value = v.model;
            document.getElementById('editFuelType').value = v.fuel_type;
            document.getElementById('editMileageRange').value = v.mileage_range || '';
            document.getElementById('editSeats').value = v.seats;
            document.getElementById('editTransmission').value = v.transmission;
            document.getElementById('editRentPerDay').value = v.rent_per_day;
            document.getElementById('editStatus').value = v.status;

            const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('editVehicleModal'));
            modal.show();
        })
        .catch(err => {
            console.error("Error loading vehicle details:", err);
            showToast(err.message, 'danger');
        });
}

// UPDATE Vehicle
function handleUpdateVehicle(e) {
    e.preventDefault();
    const vehicleId = document.getElementById('editVehicleId').value;
    const form = document.getElementById('editVehicleForm');

    const formData = new FormData();
    formData.append('name', document.getElementById('editName').value);
    formData.append('type', document.getElementById('editType').value);
    formData.append('brand', document.getElementById('editBrand').value);
    formData.append('model', document.getElementById('editModel').value);
    formData.append('fuel_type', document.getElementById('editFuelType').value);
    formData.append('mileage_range', document.getElementById('editMileageRange').value);
    formData.append('seats', document.getElementById('editSeats').value);
    formData.append('transmission', document.getElementById('editTransmission').value);
    formData.append('rent_per_day', document.getElementById('editRentPerDay').value);
    formData.append('status', document.getElementById('editStatus').value);

    const fileInput = document.getElementById('editImage');
    if (fileInput.files.length > 0) {
        formData.append('image', fileInput.files[0]);
    }

    adminFetch(`/api/vehicles/${encodeURIComponent(vehicleId)}`, {
        method: 'PUT',
        body: formData
    })
    .then(data => {
        const modalEl = document.getElementById('editVehicleModal');
        const modal = bootstrap.Modal.getInstance(modalEl);
        if (modal) modal.hide();
        form.reset();

        showToast(data.message || "Vehicle updated successfully!");
        refreshDashboard();
    })
    .catch(err => {
        console.error("Error updating vehicle:", err);
        showToast("Error updating vehicle: " + err.message, 'danger');
    });
}

// DELETE Vehicle
function deleteVehicle(vehicleId) {
    if (!confirm(`Are you sure you want to delete vehicle ID: ${vehicleId}?`)) {
        return;
    }

    adminFetch(`/api/vehicles/${encodeURIComponent(vehicleId)}`, {
        method: 'DELETE'
    })
    .then(data => {
        showToast(data.message || "Vehicle registry record deleted successfully!");
        refreshDashboard();
    })
    .catch(err => {
        console.error("Delete call failed:", err);
        showToast("Delete Error: " + err.message, 'danger');
    });
}

// ==========================================
// 4. ACTIVE RENTALS & RETURNS LOGIC
// ==========================================
function loadActiveRentalsTable() {
    adminFetch('/api/rentals')
        .then(rentals => {
            const list = document.getElementById('activeRentalsList');
            list.innerHTML = '';

            const active = rentals.filter(r => r.status === 'Rented');

            if (active.length === 0) {
                list.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-4">No active rentals currently checked out.</td></tr>`;
                return;
            }

            active.forEach(r => {
                list.innerHTML += `
                <tr>
                    <td class="fw-bold text-xs">#${r.rental_id}</td>
                    <td>
                        <div>
                            <h6 class="mb-0 text-sm fw-semibold">${escapeHtml(r.customer_name)}</h6>
                            <span class="text-muted text-xs">${escapeHtml(r.customer_email)}</span>
                        </div>
                    </td>
                    <td>
                        <div>
                            <h6 class="mb-0 text-sm fw-semibold">${escapeHtml(r.vehicle_name)}</h6>
                            <span class="text-muted text-xs">${escapeHtml(r.vehicle_type)} | \u20B9${Number(r.rent_per_day).toFixed(2)}/day</span>
                        </div>
                    </td>
                    <td>
                        <span class="text-xs text-muted">${escapeHtml(r.pickup_date)} to ${escapeHtml(r.return_date)}</span>
                    </td>
                    <td class="fw-bold text-success text-sm">
                        \u20B9${Number(r.total_amount).toFixed(2)}
                        <span class="text-muted text-xs d-block">${escapeHtml(r.payment_method || 'Stripe Checkout')} · ${escapeHtml(r.provider_payment_id || '')}</span>
                    </td>
                    <td class="text-end">
                        <button class="btn btn-success btn-sm px-3 rounded-pill fw-semibold btn-xs" onclick="returnVehicle(${r.rental_id})">
                            <i class="fa-solid fa-rotate-left me-1"></i> Return Vehicle
                        </button>
                    </td>
                </tr>`;
            });
        })
        .catch(err => console.error("Error reading active rentals:", err));
}

// RETURN action trigger
function returnVehicle(rentalId) {
    if (!confirm("Confirm vehicle return. Generate final settling invoice?")) return;

    adminFetch(`/api/return/${rentalId}`, {
        method: 'POST'
    })
    .then(data => {
        const inv = data.invoice;

        document.getElementById('retRefId').textContent = inv.rental_id;
        document.getElementById('retCustName').textContent = inv.customer_name;
        document.getElementById('retVehicleName').textContent = inv.vehicle_name;
        document.getElementById('retDailyRate').textContent = `\u20B9${Number(inv.rent_per_day).toFixed(2)}`;
        document.getElementById('retTotalDays').textContent = `${inv.total_days} day(s)`;
        document.getElementById('retPickupDate').textContent = inv.pickup_date;
        document.getElementById('retReturnDate').textContent = inv.return_date;
        document.getElementById('retTotalAmount').textContent = Number(inv.total_amount).toFixed(2);

        const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('returnBillModal'));
        modal.show();

        showToast("Vehicle returned successfully!");
        refreshDashboard();
    })
    .catch(err => {
        console.error("Return submit failure:", err);
        showToast("Return error: " + err.message, 'danger');
    });
}

// ==========================================
// 5. RENTAL HISTORY LEDGER LOGIC
// ==========================================
function loadHistoryTable() {
    const searchVal = document.getElementById('searchHistory').value.toLowerCase().trim();
    const statusVal = document.getElementById('filterHistoryStatus').value;

    adminFetch('/api/rentals')
        .then(rentals => {
            const list = document.getElementById('historyList');
            list.innerHTML = '';

            const filtered = rentals.filter(r => {
                const matchText = searchVal === '' ||
                    r.customer_name.toLowerCase().includes(searchVal) ||
                    r.customer_email.toLowerCase().includes(searchVal) ||
                    r.vehicle_name.toLowerCase().includes(searchVal);

                const matchStatus = statusVal === '' || r.status === statusVal;

                return matchText && matchStatus;
            });

            if (filtered.length === 0) {
                list.innerHTML = `<tr><td colspan="9" class="text-center text-muted py-4">No historical records match filters.</td></tr>`;
                return;
            }

            filtered.forEach(r => {
                const statusClass = r.status === 'Returned' ? 'bg-success-light text-success'
                    : r.status === 'Rented' ? 'bg-warning-light text-warning'
                    : r.status === 'Payment Pending' ? 'bg-info-subtle text-info-emphasis'
                    : 'bg-secondary-subtle text-secondary';
                const paymentClass = r.payment_status === 'Paid' ? 'bg-success-light text-success'
                    : r.payment_status === 'Pending' ? 'bg-warning-light text-warning'
                    : 'bg-secondary-subtle text-secondary';

                list.innerHTML += `
                <tr>
                    <td class="fw-bold text-xs">#${r.rental_id}</td>
                    <td>
                        <div>
                            <span class="fw-semibold text-sm d-block">${escapeHtml(r.customer_name)}</span>
                            <span class="text-muted text-xs">${escapeHtml(r.customer_phone)} | ${escapeHtml(r.customer_email)}</span>
                        </div>
                    </td>
                    <td>
                        <div>
                            <span class="fw-semibold text-sm d-block">${escapeHtml(r.vehicle_name)}</span>
                            <span class="text-muted text-xs">${escapeHtml(r.vehicle_type)} (\u20B9${Number(r.rent_per_day).toFixed(2)}/day)</span>
                        </div>
                    </td>
                    <td class="text-xs text-muted">${escapeHtml(r.pickup_date)}</td>
                    <td class="text-xs text-muted">${escapeHtml(r.return_date)}</td>
                    <td class="text-sm">${r.total_days}</td>
                    <td class="fw-bold text-primary text-sm">\u20B9${Number(r.total_amount).toFixed(2)}</td>
                    <td><span class="badge ${statusClass} rounded-pill px-2.5 py-1 text-xs">${escapeHtml(r.status)}</span></td>
                    <td>
                        <span class="badge ${paymentClass} rounded-pill px-2.5 py-1 text-xs">${escapeHtml(r.payment_status || 'Not Required')}</span>
                        <span class="text-muted text-xs d-block">${escapeHtml(r.payment_method || '')}${r.provider_payment_id ? ` · ${escapeHtml(r.provider_payment_id)}` : ''}</span>
                    </td>
                </tr>`;
            });
        })
        .catch(err => console.error("Error downloading history log:", err));
}

// ==========================================
// 6. CUSTOMER CONTACT MESSAGES LOGIC
// ==========================================
function loadMessagesTable() {
    const list = document.getElementById('messagesList');
    if (!list) return;

    adminFetch('/api/admin/messages')
        .then(messages => {
            list.innerHTML = '';

            if (!Array.isArray(messages) || messages.length === 0) {
                list.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-4">No customer inquiries yet.</td></tr>`;
                return;
            }

            messages.forEach(m => {
                const isUnread = m.status === 'Unread';
                const statusBadge = isUnread
                    ? `<span class="badge bg-danger-light text-danger rounded-pill px-2.5 py-1 text-xs">Unread</span>`
                    : `<span class="badge bg-success-light text-success rounded-pill px-2.5 py-1 text-xs">Read</span>`;

                list.innerHTML += `
                <tr class="${isUnread ? 'fw-semibold' : ''}">
                    <td class="fw-bold text-xs">#${m.message_id}</td>
                    <td>
                        <span class="d-block text-sm">${escapeHtml(m.name)}</span>
                        <span class="text-muted text-xs fw-normal">${escapeHtml(m.email)}</span>
                    </td>
                    <td>
                        <span class="d-block text-sm">${escapeHtml(m.subject)}</span>
                        <span class="text-muted text-xs fw-normal">${escapeHtml(m.message)}</span>
                    </td>
                    <td class="text-xs text-muted">${escapeHtml(m.created_at || '')}</td>
                    <td>${statusBadge}</td>
                    <td class="text-end">
                        <div class="d-flex justify-content-end gap-2">
                            <button class="btn btn-outline-primary btn-xs rounded-pill px-2.5 py-1 text-xs" onclick="toggleMessageStatus(${m.message_id})">
                                ${isUnread ? 'Mark Read' : 'Mark Unread'}
                            </button>
                            <button class="btn btn-outline-danger btn-xs rounded-circle" style="width: 30px; height: 30px; padding:0; display: inline-flex; align-items:center; justify-content:center;" onclick="deleteMessage(${m.message_id})" title="Delete">
                                <i class="fa-solid fa-trash-can text-xs"></i>
                            </button>
                        </div>
                    </td>
                </tr>`;
            });
        })
        .catch(err => console.error("Error loading customer messages:", err));
}

function toggleMessageStatus(messageId) {
    adminFetch(`/api/admin/messages/${messageId}/read`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
    })
    .then(() => {
        loadKPIStats();
        loadMessagesTable();
    })
    .catch(err => showToast("Failed to update message: " + err.message, 'danger'));
}

function deleteMessage(messageId) {
    if (!confirm(`Delete customer message #${messageId}?`)) return;

    adminFetch(`/api/admin/messages/${messageId}`, {
        method: 'DELETE'
    })
    .then(() => {
        showToast("Message deleted");
        loadKPIStats();
        loadMessagesTable();
    })
    .catch(err => showToast("Failed to delete message: " + err.message, 'danger'));
}
