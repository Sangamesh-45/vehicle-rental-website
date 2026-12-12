/**
 * DriveEase App Controller
 * Manages Home and Available Vehicles UI, filters, validations, bookings, lookup, contact, and newsletter
 */

let currentFleet = [];
let currentRentPerDay = 0;
let selectedUpiApp = 'Google Pay';
let upiQrReference = '';
let upiQrRequestId = 0;
let upiCountdownInterval = null;
let upiAutoApprovalTimeout = null;
let activeUpiSimulation = null;
let upiSimulationInProgress = false;

document.addEventListener('DOMContentLoaded', () => {
    const isHomePage = document.getElementById('featuredContainer') !== null;
    const isVehiclesPage = document.getElementById('fleetContainer') !== null;

    initSiteContactInfo();
    initVehicleDetails();
    initNewsletterForms();
    initLegalLinks();

    if (isHomePage) {
        initHomePage();
    } else if (isVehiclesPage) {
        initVehiclesPage();
        handleStripeCheckoutReturn();
    }
});

function initSiteContactInfo() {
    let activePhone = '+91 79969 86614';
    let activeEmail = 'sangameshneradagi@gmail.com';

    function showContactFeedback(msg) {
        const box = document.getElementById('contactActionFeedback');
        if (!box) return;
        box.textContent = msg;
        box.classList.remove('d-none');
    }

    function applyContactInfo(info) {
        activePhone = info.phone || activePhone;
        activeEmail = info.email || activeEmail;
        const cleanDigits = String(activePhone).replace(/\D/g, '');
        const telHref = 'tel:' + String(activePhone).replace(/[^+\d]/g, '');
        const mailHref = 'mailto:' + String(activeEmail).trim();
        const waHref = 'https://wa.me/' + cleanDigits;
        const gmailHref = `https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(activeEmail)}&su=${encodeURIComponent('DriveEase Rental Inquiry')}`;

        document.querySelectorAll('.site-address').forEach(el => {
            el.textContent = info.address;
        });
        document.querySelectorAll('.site-phone-link').forEach(el => {
            el.href = telHref;
            const icon = el.querySelector('i');
            el.textContent = '';
            if (icon) {
                el.appendChild(icon);
                el.appendChild(document.createTextNode(' '));
            }
            el.appendChild(document.createTextNode(activePhone));
        });
        document.querySelectorAll('.site-phone-btn').forEach(el => {
            el.href = telHref;
        });
        document.querySelectorAll('.site-whatsapp-btn').forEach(el => {
            el.href = waHref;
        });
        document.querySelectorAll('.site-email-link').forEach(el => {
            el.href = mailHref;
            const icon = el.querySelector('i');
            el.textContent = '';
            if (icon) {
                el.appendChild(icon);
                el.appendChild(document.createTextNode(' '));
            }
            el.appendChild(document.createTextNode(activeEmail));
        });
        document.querySelectorAll('.site-email-btn').forEach(el => {
            el.href = `${mailHref}?subject=${encodeURIComponent('DriveEase Rental Inquiry')}`;
        });
        document.querySelectorAll('.site-gmail-btn').forEach(el => {
            el.href = gmailHref;
        });
    }

    document.querySelectorAll('.copy-phone-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(activePhone);
                showContactFeedback(`Copied phone number: ${activePhone}`);
            } catch (_) {
                showContactFeedback(`Phone number: ${activePhone}`);
            }
        });
    });

    document.querySelectorAll('.copy-email-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(activeEmail);
                showContactFeedback(`Copied email address: ${activeEmail}`);
            } catch (_) {
                showContactFeedback(`Email address: ${activeEmail}`);
            }
        });
    });

    function ensureCallSupportModal() {
        if (document.getElementById('callSupportModal')) return;
        const modalHtml = `
        <div class="modal fade" id="callSupportModal" tabindex="-1" aria-hidden="true">
            <div class="modal-dialog modal-dialog-centered">
                <div class="modal-content border-0 rounded-4 shadow-lg overflow-hidden">
                    <div class="modal-header bg-primary text-white border-0 py-3">
                        <h5 class="modal-title font-outfit fw-bold"><i class="fa-solid fa-phone-volume me-2"></i>Call DriveEase Support</h5>
                        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
                    </div>
                    <div class="modal-body p-4">
                        <div class="text-center bg-light-section rounded-3 p-3 mb-3">
                            <span class="text-muted text-xs d-block mb-1">24/7 Customer Helpline</span>
                            <h4 class="font-outfit fw-bold text-primary mb-2" id="callModalNumber"></h4>
                            <div class="d-flex justify-content-center gap-2 flex-wrap">
                                <a href="#" id="callModalTelLink" class="btn btn-primary btn-sm rounded-pill px-3">
                                    <i class="fa-solid fa-phone me-1"></i> Open Phone Dialer
                                </a>
                                <a href="#" id="callModalWaLink" target="_blank" rel="noopener noreferrer" class="btn btn-success btn-sm rounded-pill px-3">
                                    <i class="fa-brands fa-whatsapp me-1"></i> WhatsApp Call / Chat
                                </a>
                                <button type="button" id="callModalCopyBtn" class="btn btn-outline-secondary btn-sm rounded-pill px-3">
                                    <i class="fa-regular fa-copy me-1"></i> Copy
                                </button>
                            </div>
                            <div id="callModalCopyStatus" class="small text-success mt-2 d-none"></div>
                        </div>

                        <hr class="my-3">
                        <h6 class="font-outfit fw-bold mb-2">Or Request an Instant Callback</h6>
                        <p class="text-muted text-xs mb-3">On a computer without a phone dialer? Enter your number and our Bengaluru desk will call you back.</p>
                        <form id="callbackRequestForm" class="row g-2">
                            <div class="col-sm-5">
                                <input type="text" class="form-control form-control-sm" id="callbackName" placeholder="Your Name" required>
                            </div>
                            <div class="col-sm-5">
                                <input type="tel" class="form-control form-control-sm" id="callbackPhone" placeholder="Your Mobile (+91...)" required>
                            </div>
                            <div class="col-sm-2">
                                <button type="submit" id="callbackSubmitBtn" class="btn btn-primary btn-sm w-100">Send</button>
                            </div>
                        </form>
                        <div id="callbackFeedback" class="small mt-2 d-none"></div>
                    </div>
                </div>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', modalHtml);

        document.getElementById('callModalCopyBtn').addEventListener('click', async () => {
            const statusEl = document.getElementById('callModalCopyStatus');
            try {
                await navigator.clipboard.writeText(activePhone);
                statusEl.textContent = `Copied ${activePhone} to clipboard!`;
            } catch (_) {
                statusEl.textContent = `Number: ${activePhone}`;
            }
            statusEl.classList.remove('d-none');
        });

        document.getElementById('callbackRequestForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fb = document.getElementById('callbackFeedback');
            const btn = document.getElementById('callbackSubmitBtn');
            const name = document.getElementById('callbackName').value.trim();
            const phone = document.getElementById('callbackPhone').value.trim();

            fb.className = 'small mt-2 text-muted';
            fb.textContent = 'Sending callback request...';
            btn.disabled = true;

            try {
                const res = await fetch('/api/contact', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name,
                        email: activeEmail,
                        subject: `Callback Request: ${phone}`,
                        message: `Customer ${name} requested a phone callback at ${phone}.`
                    })
                });
                const data = await res.json();
                if (!res.ok) {
                    fb.className = 'small mt-2 text-danger';
                    fb.textContent = data.error || 'Could not send callback request.';
                } else {
                    fb.className = 'small mt-2 text-success';
                    fb.textContent = `Callback requested for ${phone}! ${data.email_sent ? 'Emailed our team.' : 'Saved to our desk.'}`;
                    e.target.reset();
                }
            } catch (_) {
                fb.className = 'small mt-2 text-danger';
                fb.textContent = 'Network error. Please try again.';
            } finally {
                btn.disabled = false;
            }
        });
    }

    function openCallSupportModal() {
        ensureCallSupportModal();
        const cleanDigits = String(activePhone).replace(/\D/g, '');
        const telHref = 'tel:' + String(activePhone).replace(/[^+\d]/g, '');
        document.getElementById('callModalNumber').textContent = activePhone;
        document.getElementById('callModalTelLink').href = telHref;
        document.getElementById('callModalWaLink').href = 'https://wa.me/' + cleanDigits;
        document.getElementById('callModalCopyStatus').classList.add('d-none');
        bootstrap.Modal.getOrCreateInstance(document.getElementById('callSupportModal')).show();
    }

    document.querySelectorAll('.site-phone-link, .site-phone-btn').forEach(el => {
        el.addEventListener('click', (e) => {
            const isMobileDevice = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
            if (!isMobileDevice) {
                e.preventDefault();
                openCallSupportModal();
            }
        });
    });

    fetch('/api/site-info')
        .then(res => res.ok ? res.json() : null)
        .then(info => {
            if (info) applyContactInfo(info);
        })
        .catch(() => {});
}

function getLocalTodayStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function parseISODateUTC(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isValidIndianMobile(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    const mobile = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    return /^[6-9]\d{9}$/.test(mobile);
}

// ==========================================
// HOME PAGE LOGIC
// ==========================================
function initHomePage() {
    fetch('/api/vehicles?available=true')
        .then(res => res.json())
        .then(vehicles => {
            currentFleet = vehicles;
            const container = document.getElementById('featuredContainer');
            if (!Array.isArray(vehicles) || vehicles.length === 0) {
                container.innerHTML = `<div class="col-12 text-center text-muted"><p>No featured vehicles available at the moment.</p></div>`;
                return;
            }
            container.innerHTML = '';
            vehicles.slice(0, 3).forEach(v => {
                container.innerHTML += createVehicleCard(v);
            });
        })
        .catch(err => {
            console.error("Error fetching featured fleet:", err);
            document.getElementById('featuredContainer').innerHTML = `<div class="col-12 text-center text-danger"><p>Failed to load featured vehicles.</p></div>`;
        });

    const quickSearchBtn = document.getElementById('quickSearchBtn');
    const quickSelectType = document.getElementById('quickSelectType');
    if (quickSearchBtn && quickSelectType) {
        quickSearchBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const type = quickSelectType.value;
            window.location.href = `vehicles.html?type=${encodeURIComponent(type)}`;
        });
    }

    const contactForm = document.getElementById('contactForm');
    if (contactForm) {
        contactForm.addEventListener('submit', handleContactSubmit);
    }
}

async function handleContactSubmit(e) {
    e.preventDefault();
    const alertBox = document.getElementById('contactAlert');
    const submitBtn = document.getElementById('contactSubmitBtn');
    const payload = {
        name: document.getElementById('contactName').value.trim(),
        email: document.getElementById('contactEmail').value.trim(),
        subject: document.getElementById('contactSubject').value.trim(),
        message: document.getElementById('contactMessage').value.trim()
    };

    alertBox.className = 'alert d-none mb-3';
    submitBtn.disabled = true;
    submitBtn.innerHTML = `Sending... <span class="spinner-border spinner-border-sm ms-1" role="status" aria-hidden="true"></span>`;

    try {
        const res = await fetch('/api/contact', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (!res.ok) {
            alertBox.className = 'alert alert-danger mb-3';
            alertBox.textContent = data.error || 'Failed to send message.';
            return;
        }

        alertBox.className = 'alert alert-success mb-3';
        alertBox.textContent = data.message || 'Message sent successfully!';
        e.target.reset();
    } catch (err) {
        console.error('Contact form submit error:', err);
        alertBox.className = 'alert alert-danger mb-3';
        alertBox.textContent = 'Network error. Please try again.';
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `Send Message <i class="fa-solid fa-paper-plane ms-1 text-sm"></i>`;
    }
}

// ==========================================
// VEHICLES PAGE LOGIC
// ==========================================
function initVehiclesPage() {
    const searchFilter = document.getElementById('searchFilter');
    const typeFilter = document.getElementById('typeFilter');
    const classDependentFilters = document.getElementById('classDependentFilters');
    const fuelFilter = document.getElementById('fuelFilter');
    const transmissionFilter = document.getElementById('transmissionFilter');
    const sortFilter = document.getElementById('sortFilter');
    const fuelFilterOptions = Array.from(fuelFilter.options, option => ({
        value: option.value,
        label: option.textContent
    }));
    const transmissionFilterOptions = Array.from(transmissionFilter.options, option => ({
        value: option.value,
        label: option.textContent
    }));
    const showUnavailableToggle = document.getElementById('showUnavailableToggle');
    const resetBtn = document.getElementById('resetFilters');

    const urlParams = new URLSearchParams(window.location.search);
    const preType = urlParams.get('type');
    const preRentId = urlParams.get('rent');
    const preLookup = urlParams.get('lookup');

    if (preType && typeFilter) {
        typeFilter.value = preType;
    }

    const updateClassDependentFilters = () => {
        const vehicleType = typeFilter.value;
        const hasVehicleClass = vehicleType !== '';
        const hideTransmission = vehicleType === 'Bike' || vehicleType === 'Scooter';
        classDependentFilters.classList.toggle('d-none', !hasVehicleClass);
        transmissionFilter.closest('.mb-3').classList.toggle('d-none', hideTransmission);
        const updateOptions = (select, options, excludedValue) => {
            const selectedValue = select.value;
            select.replaceChildren(...options
                .filter(option => !hideTransmission || option.value !== excludedValue)
                .map(option => new Option(option.label, option.value)));
            select.value = options.some(option => option.value === selectedValue) &&
                (!hideTransmission || selectedValue !== excludedValue)
                ? selectedValue
                : '';
        };
        updateOptions(fuelFilter, fuelFilterOptions, 'Diesel');
        updateOptions(transmissionFilter, transmissionFilterOptions, 'Automatic');

        if (!hasVehicleClass) {
            fuelFilter.value = '';
            transmissionFilter.value = '';
            sortFilter.value = '';
        }
    };
    updateClassDependentFilters();

    loadVehicles(preRentId);

    if (preLookup === '1') {
        const lookupModalEl = document.getElementById('lookupModal');
        if (lookupModalEl) {
            new bootstrap.Modal(lookupModalEl).show();
        }
    }

    searchFilter.addEventListener('input', filterAndRender);
    typeFilter.addEventListener('change', () => {
        updateClassDependentFilters();
        filterAndRender();
    });
    if (fuelFilter) fuelFilter.addEventListener('change', filterAndRender);
    if (transmissionFilter) transmissionFilter.addEventListener('change', filterAndRender);
    sortFilter.addEventListener('change', filterAndRender);
    if (showUnavailableToggle) showUnavailableToggle.addEventListener('change', filterAndRender);

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            searchFilter.value = '';
            typeFilter.value = '';
            updateClassDependentFilters();
            if (fuelFilter) fuelFilter.value = '';
            if (transmissionFilter) transmissionFilter.value = '';
            sortFilter.value = '';
            if (showUnavailableToggle) showUnavailableToggle.checked = false;
            filterAndRender();
        });
    }

    const rentPickup = document.getElementById('rentPickup');
    const rentReturn = document.getElementById('rentReturn');
    const today = getLocalTodayStr();
    rentPickup.setAttribute('min', today);
    rentReturn.setAttribute('min', today);

    rentPickup.addEventListener('change', () => {
        rentReturn.setAttribute('min', rentPickup.value || today);
        if (rentReturn.value && rentReturn.value < rentPickup.value) {
            rentReturn.value = rentPickup.value;
        }
        calculateRealTimeRent();
    });
    rentReturn.addEventListener('change', calculateRealTimeRent);

    const rentForm = document.getElementById('rentForm');
    const phoneInput = document.getElementById('custPhone');
    const phoneValidationMessage = 'Enter a valid 10-digit Indian mobile number, with optional +91 country code.';
    phoneInput.addEventListener('input', () => {
        phoneInput.setCustomValidity(
            !phoneInput.value || isValidIndianMobile(phoneInput.value) ? '' : phoneValidationMessage
        );
    });
    rentForm.addEventListener('reset', () => phoneInput.setCustomValidity(''));
    rentForm.addEventListener('submit', handleBookingSubmit);
    rentForm.addEventListener('reset', resetUpiSimulationUi);
    initPaymentMethodSelector();

    const lookupForm = document.getElementById('lookupForm');
    if (lookupForm) {
        lookupForm.addEventListener('submit', handleBookingLookup);
    }
}

/**
 * Feeds fleet collection from backend API
 */
function loadVehicles(autoOpenVehicleId = null) {
    fetch('/api/vehicles')
        .then(res => res.json())
        .then(data => {
            currentFleet = Array.isArray(data) ? data : [];
            filterAndRender();

            if (autoOpenVehicleId) {
                const target = currentFleet.find(v => v.vehicle_id === autoOpenVehicleId);
                if (target && target.status === 'Available' && Number(target.is_listed) !== 0) {
                    openRentModal(target);
                }
            }
        })
        .catch(err => {
            console.error("Error loading fleet:", err);
            document.getElementById('fleetContainer').innerHTML = `<div class="col-12 text-center text-danger"><p>Failed to load vehicles. Please try again later.</p></div>`;
        });
}

/**
 * Filter and sort results locally for responsiveness
 */
function filterAndRender() {
    const searchVal = document.getElementById('searchFilter').value.toLowerCase().trim();
    const typeVal = document.getElementById('typeFilter').value;
    const fuelVal = document.getElementById('fuelFilter')?.value || '';
    const transVal = document.getElementById('transmissionFilter')?.value || '';
    const sortVal = document.getElementById('sortFilter').value;
    const includeUnavailable = document.getElementById('showUnavailableToggle')?.checked || false;

    let filtered = currentFleet.filter(v => {
        const matchStatus = includeUnavailable || v.status === 'Available';
        const matchText = searchVal === '' ||
            v.name.toLowerCase().includes(searchVal) ||
            v.brand.toLowerCase().includes(searchVal) ||
            String(v.model).toLowerCase().includes(searchVal);
        const matchType = typeVal === '' || v.type === typeVal;
        const matchFuel = fuelVal === '' || v.fuel_type === fuelVal;
        const matchTrans = transVal === '' || v.transmission === transVal;

        return matchStatus && matchText && matchType && matchFuel && matchTrans;
    });

    filtered.sort((a, b) => {
        const aUnavailable = a.status !== 'Available' || Number(a.is_listed) === 0;
        const bUnavailable = b.status !== 'Available' || Number(b.is_listed) === 0;
        if (aUnavailable !== bUnavailable) return aUnavailable ? 1 : -1;
        if (sortVal === 'low-high') return a.rent_per_day - b.rent_per_day;
        if (sortVal === 'high-low') return b.rent_per_day - a.rent_per_day;
        return 0;
    });

    const countDisplay = document.getElementById('fleetCount');
    const availableCount = filtered.filter(v => v.status === 'Available').length;
    countDisplay.textContent = includeUnavailable
        ? `Showing ${filtered.length} vehicle(s) (${availableCount} available)`
        : `Showing ${filtered.length} available vehicle(s)`;

    const container = document.getElementById('fleetContainer');
    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="col-12 text-center py-5">
                <i class="fa-solid fa-car-burst text-muted fs-1 mb-3"></i>
                <h5>No Matching Vehicles Found</h5>
                <p class="text-muted">Try adjusting your filters or search keywords.</p>
            </div>`;
        return;
    }

    container.innerHTML = '';
    filtered.forEach(v => {
        container.innerHTML += createVehicleCard(v);
    });
}

/**
 * Returns clean card HTML structure
 */
function createVehicleCard(v) {
    let badgeClass = 'bg-primary-light text-primary';
    if (v.type === 'Bike') badgeClass = 'bg-success-light text-success';
    if (v.type === 'Scooter') badgeClass = 'bg-warning-light text-warning';

    const isAvailable = v.status === 'Available';
    const actionBtn = isAvailable
        ? `<button class="btn btn-primary btn-sm px-3.5 py-2 rounded-pill fw-medium" onclick="handleRentClick('${escapeHtml(v.vehicle_id)}')">
               Rent Now <i class="fa-solid fa-key ms-1"></i>
           </button>`
        : `<button class="btn btn-secondary btn-sm px-3.5 py-2 rounded-pill fw-medium" disabled>
               Currently Rented
           </button>`;

    return `
    <div class="col-md-6 col-lg-4">
        <div class="card border-0 rounded-4 overflow-hidden shadow-sm h-100 card-glow">
            <div class="vehicle-img-container">
                <img src="${escapeHtml(v.image)}" alt="${escapeHtml(v.name)}" onerror="this.src='/uploads/default_vehicle.jpg'">
                <span class="badge ${badgeClass} position-absolute top-3 start-3 px-3 py-1.5 rounded-pill text-xs fw-semibold">
                    ${escapeHtml(v.type)}
                </span>
                ${!isAvailable ? `<span class="badge bg-dark text-white position-absolute top-3 end-3 px-3 py-1.5 rounded-pill text-xs fw-semibold">Rented</span>` : ''}
            </div>
            <div class="card-body p-4 d-flex flex-column justify-content-between">
                <div>
                    <h5 class="fw-bold font-outfit mb-1">${escapeHtml(v.name)}</h5>
                    <p class="text-muted text-xs mb-3">${escapeHtml(v.brand)} | Model Year: ${escapeHtml(v.model)}</p>
                    
                    <div class="d-flex flex-wrap gap-2 mb-4">
                        <span class="badge bg-light text-dark text-xs py-1.5 px-2.5 rounded-pill">
                            <i class="fa-solid fa-gears me-1 text-muted"></i> ${escapeHtml(v.transmission)}
                        </span>
                        <span class="badge bg-light text-dark text-xs py-1.5 px-2.5 rounded-pill">
                            <i class="fa-solid fa-gas-pump me-1 text-muted"></i> ${escapeHtml(v.fuel_type)}
                        </span>
                        <span class="badge bg-light text-dark text-xs py-1.5 px-2.5 rounded-pill">
                            <i class="fa-solid fa-chair me-1 text-muted"></i> ${Number(v.seats)} Seats
                        </span>
                    </div>
                </div>

                <div class="d-flex align-items-center justify-content-between border-top pt-3 mt-auto">
                    <div>
                        <span class="text-muted text-xs d-block">Price / Day</span>
                        <h4 class="fw-bold text-primary font-outfit mb-0">&#8377;${Number(v.rent_per_day).toFixed(2)}</h4>
                    </div>
                    <div class="d-flex flex-column gap-2 align-items-end">
                        <button class="btn btn-outline-primary btn-sm px-3 rounded-pill fw-medium vehicle-details-btn" type="button" data-vehicle-id="${escapeHtml(v.vehicle_id)}">
                            View Details
                        </button>
                        ${actionBtn}
                    </div>
                </div>
            </div>
        </div>
    </div>`;
}

function initVehicleDetails() {
    document.addEventListener('click', event => {
        const button = event.target.closest('.vehicle-details-btn');
        if (!button) return;

        const vehicle = currentFleet.find(v => v.vehicle_id === button.dataset.vehicleId);
        if (vehicle) showVehicleDetails(vehicle);
    });
}

function showVehicleDetails(vehicle) {
    const modalEl = document.getElementById('vehicleDetailsModal');
    const image = document.getElementById('vehicleDetailsImage');
    document.getElementById('vehicleDetailsName').textContent = vehicle.name;
    image.src = vehicle.image || '/uploads/default_vehicle.jpg';
    image.alt = vehicle.name;
    image.onerror = () => {
        image.onerror = null;
        image.src = '/uploads/default_vehicle.jpg';
    };

    const details = [
        ['Vehicle ID', vehicle.vehicle_id],
        ['Brand', vehicle.brand],
        ['Model year', vehicle.model],
        ['Vehicle type', vehicle.type],
        ['Fuel type', vehicle.fuel_type],
        ['Approx. mileage / range', vehicle.mileage_range],
        ['Seats', vehicle.seats],
        ['Transmission', vehicle.transmission],
        ['Rental rate', `₹${Number(vehicle.rent_per_day).toFixed(2)} per day`],
        ['Availability', vehicle.status]
    ];
    document.getElementById('vehicleDetailsList').innerHTML = details.map(([label, value]) => `
        <div class="col-sm-6">
            <div class="bg-light-section rounded-3 p-3 h-100">
                <span class="text-muted text-xs d-block">${escapeHtml(label)}</span>
                <span class="fw-semibold">${escapeHtml(value == null || value === '' ? 'Not specified' : String(value))}</span>
            </div>
        </div>
    `).join('');

    bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function handleRentClick(vehicleId) {
    const rentModalEl = document.getElementById('rentModal');
    if (!rentModalEl) {
        window.location.href = `vehicles.html?rent=${encodeURIComponent(vehicleId)}`;
        return;
    }

    const vehicle = currentFleet.find(v => v.vehicle_id === vehicleId);
    if (vehicle) {
        openRentModal(vehicle);
    }
}

/**
 * Triggers modal form configuration
 */
function openRentModal(v) {
    const form = document.getElementById('rentForm');
    form.reset();
    document.getElementById('custPhone').setCustomValidity('');

    const today = getLocalTodayStr();
    const rentPickup = document.getElementById('rentPickup');
    const rentReturn = document.getElementById('rentReturn');
    rentPickup.setAttribute('min', today);
    rentReturn.setAttribute('min', today);

    document.getElementById('modalVehicleId').value = v.vehicle_id;
    document.getElementById('modalVehicleName').textContent = v.name;
    document.getElementById('modalVehicleType').textContent = v.type;
    document.getElementById('modalVehiclePrice').textContent = Number(v.rent_per_day).toFixed(2);
    document.getElementById('modalVehicleSpecs').textContent = `${v.brand} | ${v.model}`;
    document.getElementById('modalVehicleImage').src = v.image;

    const errBox = document.getElementById('rentErrorAlert');
    if (errBox) {
        errBox.classList.add('d-none');
        errBox.textContent = '';
    }

    currentRentPerDay = Number(v.rent_per_day);

    document.getElementById('calcDaysDisplay').textContent = "0 days";
    document.getElementById('calcAmountDisplay').textContent = "\u20B90.00";
    updatePaymentMethodUI();

    const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('rentModal'));
    modal.show();
}

function initPaymentMethodSelector() {
    document.querySelectorAll('input[name="paymentMethod"]').forEach(input => {
        input.addEventListener('change', updatePaymentMethodUI);
    });

    document.querySelectorAll('.upi-app-button').forEach(button => {
        button.addEventListener('click', () => {
            selectedUpiApp = button.dataset.upiApp;
            document.querySelectorAll('.upi-app-button').forEach(appButton => {
                const selected = appButton === button;
                appButton.classList.toggle('active', selected);
                appButton.setAttribute('aria-pressed', String(selected));
            });
            if (selectedUpiApp === 'UPI ID') {
                document.getElementById('upiIdInput').focus();
            }
        });
    });

    const upiIdInput = document.getElementById('upiIdInput');
    upiIdInput.addEventListener('input', () => {
        const valid = /^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiIdInput.value.trim());
        upiIdInput.setCustomValidity(!upiIdInput.value || valid ? '' : 'Enter a valid UPI ID, such as username@upi or number@ybl.');
    });

    document.getElementById('upiApproveButton').addEventListener('click', approveUpiSimulation);
    document.getElementById('upiCancelButton').addEventListener('click', cancelUpiSimulation);
    updatePaymentMethodUI();
}

function isUpiPaymentSelected() {
    const selected = document.querySelector('input[name="paymentMethod"]:checked');
    return Boolean(selected && selected.value === 'upi');
}

function getEstimatedTotalAmount() {
    const start = parseISODateUTC(document.getElementById('rentPickup').value);
    const end = parseISODateUTC(document.getElementById('rentReturn').value);
    if (!start || !end || end < start || !Number.isFinite(currentRentPerDay)) return 0;
    const totalDays = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
    return Number((totalDays * currentRentPerDay).toFixed(2));
}

function updatePaymentMethodUI() {
    const upiSelected = isUpiPaymentSelected();
    const upiPanel = document.getElementById('upiPaymentPanel');
    const cardHint = document.getElementById('cardPaymentHint');
    const upiIdInput = document.getElementById('upiIdInput');
    const confirmButton = document.getElementById('confirmBookingBtn');

    upiPanel.classList.toggle('d-none', !upiSelected);
    cardHint.classList.toggle('d-none', upiSelected);
    upiIdInput.disabled = !upiSelected;
    upiIdInput.required = upiSelected;
    upiIdInput.setCustomValidity('');

    if (upiSelected) {
        confirmButton.innerHTML = `Pay \u20B9${getEstimatedTotalAmount().toFixed(2)} via UPI <i class="fa-solid fa-mobile-screen-button ms-1"></i>`;
        refreshUpiDemoQr();
    } else {
        confirmButton.innerHTML = `Confirm &amp; Pay <i class="fa-solid fa-credit-card ms-1"></i>`;
    }
}

async function refreshUpiDemoQr() {
    const amount = getEstimatedTotalAmount();
    const image = document.getElementById('upiQrImage');
    const placeholder = document.getElementById('upiQrPlaceholder');
    const errorBox = document.getElementById('upiQrError');
    const requestId = ++upiQrRequestId;
    upiQrReference = '';
    errorBox.classList.add('d-none');
    image.classList.add('d-none');

    if (!isUpiPaymentSelected() || amount <= 0) {
        placeholder.textContent = 'Choose valid dates to generate a demo QR.';
        placeholder.classList.remove('d-none');
        return '';
    }

    placeholder.textContent = 'Generating demo QR…';
    placeholder.classList.remove('d-none');
    try {
        const response = await fetch('/api/payment/upi-qr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount })
        });
        const data = await response.json();
        if (!response.ok || !data.qr_data_url || !data.transaction_reference) {
            throw new Error(data.error || 'Could not generate the UPI demo QR.');
        }
        if (requestId !== upiQrRequestId) return '';
        image.src = data.qr_data_url;
        image.classList.remove('d-none');
        placeholder.classList.add('d-none');
        upiQrReference = data.transaction_reference;
        return upiQrReference;
    } catch (error) {
        if (requestId === upiQrRequestId) {
            placeholder.classList.add('d-none');
            errorBox.textContent = error.message || 'Could not generate the UPI demo QR.';
            errorBox.classList.remove('d-none');
        }
        return '';
    }
}

function clearUpiSimulationTimers() {
    if (upiCountdownInterval) {
        clearInterval(upiCountdownInterval);
        upiCountdownInterval = null;
    }
    if (upiAutoApprovalTimeout) {
        clearTimeout(upiAutoApprovalTimeout);
        upiAutoApprovalTimeout = null;
    }
}

function resetUpiSimulationUi() {
    clearUpiSimulationTimers();
    activeUpiSimulation = null;
    upiSimulationInProgress = false;
    selectedUpiApp = 'Google Pay';
    upiQrReference = '';

    const cardOption = document.getElementById('paymentMethodCard');
    if (cardOption) cardOption.checked = true;
    const upiIdInput = document.getElementById('upiIdInput');
    if (upiIdInput) {
        upiIdInput.value = '';
        upiIdInput.setCustomValidity('');
    }
    document.querySelectorAll('.upi-app-button').forEach(button => {
        const selected = button.dataset.upiApp === selectedUpiApp;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
    });
    const fields = document.getElementById('bookingFields');
    const awaitingPanel = document.getElementById('upiAwaitingPanel');
    const footer = document.getElementById('bookingFormFooter');
    if (fields) fields.classList.remove('d-none');
    if (awaitingPanel) awaitingPanel.classList.add('d-none');
    if (footer) footer.classList.remove('d-none');
    if (cardOption) updatePaymentMethodUI();
}

async function startUpiSimulation(bookingData) {
    const upiIdInput = document.getElementById('upiIdInput');
    const upiId = upiIdInput.value.trim();
    const validUpiId = /^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId);
    upiIdInput.setCustomValidity(validUpiId ? '' : 'Enter a valid UPI ID, such as username@upi or number@ybl.');
    if (!upiIdInput.reportValidity()) return;

    let transactionReference = upiQrReference;
    if (!transactionReference) transactionReference = await refreshUpiDemoQr();
    if (!transactionReference) {
        document.getElementById('rentErrorAlert').textContent = 'The UPI demo is unavailable. Please try again or choose card.';
        document.getElementById('rentErrorAlert').classList.remove('d-none');
        return;
    }

    activeUpiSimulation = {
        bookingData,
        paymentApp: selectedUpiApp,
        upiId,
        transactionReference
    };
    document.getElementById('upiApprovalAmount').textContent = `\u20B9${bookingData.total_amount.toFixed(2)}`;
    document.getElementById('upiTransactionReference').textContent = transactionReference;
    document.getElementById('upiCountdown').textContent = '02:00';
    document.getElementById('upiApprovalStatus').textContent = 'This sandbox will auto-approve in 4 seconds for demo purposes.';
    document.getElementById('upiApproveButton').disabled = false;
    document.getElementById('bookingFields').classList.add('d-none');
    document.getElementById('bookingFormFooter').classList.add('d-none');
    document.getElementById('upiAwaitingPanel').classList.remove('d-none');

    let secondsRemaining = 120;
    upiCountdownInterval = setInterval(() => {
        secondsRemaining -= 1;
        const minutes = Math.floor(secondsRemaining / 60).toString().padStart(2, '0');
        const seconds = (secondsRemaining % 60).toString().padStart(2, '0');
        document.getElementById('upiCountdown').textContent = `${minutes}:${seconds}`;
        if (secondsRemaining <= 0) {
            clearUpiSimulationTimers();
            document.getElementById('upiApproveButton').disabled = true;
            document.getElementById('upiApprovalStatus').textContent = 'The 2-minute demo request expired. Cancel and try again.';
        }
    }, 1000);
    upiAutoApprovalTimeout = setTimeout(approveUpiSimulation, 4000);
}

async function approveUpiSimulation() {
    if (!activeUpiSimulation || upiSimulationInProgress) return;
    upiSimulationInProgress = true;
    clearUpiSimulationTimers();
    document.getElementById('upiApproveButton').disabled = true;
    document.getElementById('upiApprovalStatus').textContent = 'Recording the sandbox approval…';

    try {
        const response = await fetch('/api/payment/upi-simulate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ...activeUpiSimulation.bookingData,
                payment_app: activeUpiSimulation.paymentApp,
                upi_id: activeUpiSimulation.upiId,
                transaction_reference: activeUpiSimulation.transactionReference
            })
        });
        const data = await response.json();
        if (!response.ok || !data.success || !data.booking) {
            throw new Error(data.error || 'Could not complete the UPI sandbox payment.');
        }

        const rentModal = bootstrap.Modal.getInstance(document.getElementById('rentModal'));
        if (rentModal) rentModal.hide();
        resetUpiSimulationUi();
        showInvoiceModal(data.booking);
        loadVehicles();
    } catch (error) {
        document.getElementById('upiAwaitingPanel').classList.add('d-none');
        document.getElementById('bookingFields').classList.remove('d-none');
        document.getElementById('bookingFormFooter').classList.remove('d-none');
        const errorBox = document.getElementById('rentErrorAlert');
        errorBox.textContent = error.message || 'Could not complete the UPI sandbox payment.';
        errorBox.classList.remove('d-none');
        activeUpiSimulation = null;
        upiSimulationInProgress = false;
    }
}

function cancelUpiSimulation() {
    clearUpiSimulationTimers();
    activeUpiSimulation = null;
    upiSimulationInProgress = false;
    document.getElementById('upiAwaitingPanel').classList.add('d-none');
    document.getElementById('bookingFields').classList.remove('d-none');
    document.getElementById('bookingFormFooter').classList.remove('d-none');
}

/**
 * Calculates days and pricing details in real time
 */
function calculateRealTimeRent() {
    const pickupVal = document.getElementById('rentPickup').value;
    const returnVal = document.getElementById('rentReturn').value;

    if (!pickupVal || !returnVal) {
        document.getElementById('calcDaysDisplay').textContent = '0 days';
        document.getElementById('calcAmountDisplay').textContent = '\u20B90.00';
        if (isUpiPaymentSelected()) updatePaymentMethodUI();
        return;
    }

    const start = parseISODateUTC(pickupVal);
    const end = parseISODateUTC(returnVal);

    if (!start || !end || end < start) {
        document.getElementById('calcDaysDisplay').textContent = "Invalid Dates";
        document.getElementById('calcAmountDisplay').textContent = "\u20B90.00";
        if (isUpiPaymentSelected()) updatePaymentMethodUI();
        return;
    }

    const diffTime = end - start;
    let totalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    if (totalDays === 0) totalDays = 1;

    const totalAmount = totalDays * currentRentPerDay;

    document.getElementById('calcDaysDisplay').textContent = `${totalDays} day(s)`;
    document.getElementById('calcAmountDisplay').textContent = `\u20B9${totalAmount.toFixed(2)}`;
    if (isUpiPaymentSelected()) updatePaymentMethodUI();
}

/**
 * Processes booking submission
 */
async function handleBookingSubmit(e) {
    e.preventDefault();

    const errBox = document.getElementById('rentErrorAlert');
    errBox.classList.add('d-none');

    const pickupVal = document.getElementById('rentPickup').value;
    const returnVal = document.getElementById('rentReturn').value;

    const start = parseISODateUTC(pickupVal);
    const end = parseISODateUTC(returnVal);
    if (!start || !end || end < start) {
        errBox.textContent = "Return date must be equal to or later than the pickup date.";
        errBox.classList.remove('d-none');
        return;
    }

    const totalDays = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
    const bookingData = {
        vehicle_id: document.getElementById('modalVehicleId').value,
        name: document.getElementById('custName').value.trim(),
        phone: document.getElementById('custPhone').value.trim(),
        email: document.getElementById('custEmail').value.trim(),
        pickup_date: pickupVal,
        return_date: returnVal,
        total_amount: Number((totalDays * currentRentPerDay).toFixed(2))
    };

    if (!isValidIndianMobile(bookingData.phone)) {
        const phoneInput = document.getElementById('custPhone');
        phoneInput.setCustomValidity('Enter a valid 10-digit Indian mobile number, with optional +91 country code.');
        phoneInput.reportValidity();
        return;
    }

    if (isUpiPaymentSelected()) {
        await startUpiSimulation(bookingData);
        return;
    }

    const confirmBtn = document.getElementById('confirmBookingBtn');
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = `Preparing secure checkout... <span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>`;
    try {
        const checkoutResponse = await fetch('/api/payment/checkout-sessions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...bookingData, payment_method: 'card' })
        });
        const data = await checkoutResponse.json();
        if (!checkoutResponse.ok || data.error) {
            throw new Error(data.error || 'Could not start Stripe Checkout.');
        }
        if (data.paid && data.booking) {
            const rentModal = bootstrap.Modal.getInstance(document.getElementById('rentModal'));
            if (rentModal) rentModal.hide();
            showInvoiceModal(data.booking);
            loadVehicles();
            return;
        }
        if (!data.url) {
            throw new Error('Stripe did not return a Checkout URL.');
        }
        window.location.href = data.url;
    } catch (err) {
        console.error('Error starting Stripe Checkout:', err);
        errBox.textContent = err.message || 'An error occurred while starting checkout. Please try again.';
        errBox.classList.remove('d-none');
        resetBookingButton(confirmBtn);
    }
}

function resetBookingButton(button) {
    button.disabled = false;
    button.innerHTML = `Pay Now <i class="fa-solid fa-credit-card ms-1"></i>`;
}

async function handleStripeCheckoutReturn() {
    const params = new URLSearchParams(window.location.search);
    const checkoutStatus = params.get('checkout');
    const feedback = document.getElementById('checkoutFeedback');
    if (!feedback || !checkoutStatus) return;

    if (checkoutStatus === 'success') {
        const sessionId = params.get('session_id');
        if (!sessionId) {
            showCheckoutFeedback('Stripe returned without a session reference. Please check My Bookings.', 'warning');
            return;
        }

        showCheckoutFeedback('Payment received. Verifying with Stripe…', 'info');
        try {
            const booking = await verifyStripeCheckoutSession(sessionId);
            if (!booking) {
                showCheckoutFeedback('Payment is still processing. Your booking will appear in My Bookings once Stripe confirms it.', 'warning');
                clearCheckoutQuery();
                return;
            }
            clearCheckoutQuery();
            feedback.classList.add('d-none');
            showInvoiceModal(booking);
            loadVehicles();
        } catch (err) {
            console.error('Stripe return verification failed:', err);
            showCheckoutFeedback(`${err.message} Your booking reference may still be processing; check My Bookings before retrying.`, 'danger');
        }
        return;
    }

    if (checkoutStatus === 'cancelled') {
        const cancelToken = params.get('cancel_token');
        if (!cancelToken) {
            showCheckoutFeedback('Checkout was cancelled. No booking was confirmed.', 'secondary');
            clearCheckoutQuery();
            return;
        }

        try {
            const response = await fetch('/api/payment/cancel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cancel_token: cancelToken })
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || 'Could not update the cancelled checkout.');
            }
            clearCheckoutQuery();
            if (result.paid) {
                showCheckoutFeedback('Payment was confirmed by Stripe.', 'success');
                showInvoiceModal(result.booking);
                loadVehicles();
            } else if (result.pending) {
                showCheckoutFeedback('Payment is still processing. Check My Bookings for an update.', 'warning');
            } else {
                showCheckoutFeedback('Checkout was cancelled. No booking was confirmed.', 'secondary');
            }
        } catch (err) {
            console.error('Stripe Checkout cancellation check failed:', err);
            showCheckoutFeedback(err.message || 'Could not confirm the payment status. Check My Bookings.', 'warning');
        }
    }
}

async function verifyStripeCheckoutSession(sessionId) {
    for (let attempt = 0; attempt < 12; attempt++) {
        const response = await fetch('/api/payment/verify-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ session_id: sessionId })
        });
        const result = await response.json();
        if (response.status === 202 && result.pending) {
            await new Promise(resolve => setTimeout(resolve, 2000));
            continue;
        }
        if (!response.ok || !result.success) {
            throw new Error(result.error || 'Stripe could not confirm this payment yet.');
        }
        return result.booking;
    }
    return null;
}

function showCheckoutFeedback(message, type) {
    const feedback = document.getElementById('checkoutFeedback');
    if (!feedback) return;
    feedback.className = `alert alert-${type} mb-4`;
    feedback.textContent = message;
}

function clearCheckoutQuery() {
    const params = new URLSearchParams(window.location.search);
    params.delete('checkout');
    params.delete('session_id');
    params.delete('booking_id');
    params.delete('cancel_token');
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
}

function showInvoiceModal(inv) {
    document.getElementById('invRefId').textContent = inv.booking_id || inv.rental_id;
    document.getElementById('invCustName').textContent = inv.customer_name;
    document.getElementById('invCustEmail').textContent = inv.customer_email;
    document.getElementById('invVehicleName').textContent = inv.vehicle_model
        ? `${inv.vehicle_name} (${inv.vehicle_model})`
        : inv.vehicle_name;
    document.getElementById('invVehicleId').textContent = inv.vehicle_id || 'Not available';
    document.getElementById('invDailyRate').textContent = `\u20B9${Number(inv.rent_per_day || 0).toFixed(2)}`;
    document.getElementById('invPickupDate').textContent = inv.pickup_date;
    document.getElementById('invReturnDate').textContent = inv.return_date;
    document.getElementById('invTotalDays').textContent = `${inv.total_days} day(s)`;
    document.getElementById('invTotalAmount').textContent = Number(inv.total_amount).toFixed(2);
    document.getElementById('invPaymentStatus').textContent = inv.payment_status || 'Not Required';
    document.getElementById('invPaymentMethod').textContent = inv.payment_method || 'Not available';
    document.getElementById('invSessionId').textContent = inv.provider_session_id || 'Not available';
    document.getElementById('invPaymentId').textContent = inv.provider_payment_id || 'Not available';
    document.getElementById('invTotalLabel').textContent = inv.payment_status === 'Paid' ? 'TOTAL PAID AMOUNT' : 'TOTAL AMOUNT';
    document.getElementById('invoiceModalLabel').innerHTML = inv.payment_status === 'Paid'
        ? `<i class="fa-solid fa-circle-check me-2"></i>Payment Successful — Booking Confirmed`
        : `<i class="fa-solid fa-receipt me-2"></i>Booking Details`;

    const invoiceModal = bootstrap.Modal.getOrCreateInstance(document.getElementById('invoiceModal'));
    invoiceModal.show();
}

// ==========================================
// BOOKING LOOKUP LOGIC
// ==========================================
let lastLookupBookings = [];

async function handleBookingLookup(e) {
    e.preventDefault();
    const email = document.getElementById('lookupEmail').value.trim();
    const bookingId = document.getElementById('lookupBookingId').value.trim();
    const alertBox = document.getElementById('lookupAlert');
    const resultsBox = document.getElementById('lookupResults');
    const btn = document.getElementById('lookupBtn');

    alertBox.classList.add('d-none');
    btn.disabled = true;
    btn.textContent = '...';

    try {
        const params = new URLSearchParams({ email });
        if (bookingId) params.set('booking_id', bookingId);

        const res = await fetch(`/api/bookings/lookup?${params.toString()}`);
        const data = await res.json();

        if (!res.ok) {
            alertBox.textContent = data.error || 'Lookup failed.';
            alertBox.classList.remove('d-none');
            return;
        }

        lastLookupBookings = Array.isArray(data) ? data : [];

        if (lastLookupBookings.length === 0) {
            resultsBox.innerHTML = `<div class="text-center py-4 text-muted"><i class="fa-solid fa-folder-open fs-3 mb-2 d-block"></i>No bookings found for <strong>${escapeHtml(email)}</strong>.</div>`;
            return;
        }

        resultsBox.innerHTML = `
            <div class="table-responsive">
                <table class="table table-hover align-middle mb-0">
                    <thead class="table-light text-xs text-muted">
                        <tr>
                            <th>Ref ID</th>
                            <th>Vehicle</th>
                            <th>Dates</th>
                            <th>Total</th>
                            <th>Status</th>
                            <th class="text-end">Receipt</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${lastLookupBookings.map((b, idx) => `
                            <tr>
                                <td class="fw-bold text-xs">#${b.rental_id}</td>
                                <td>
                                    <span class="fw-semibold text-sm d-block">${escapeHtml(b.vehicle_name)}</span>
                                    <span class="text-muted text-xs">${escapeHtml(b.vehicle_type)}</span>
                                    <span class="text-muted text-xs d-block">Vehicle ID: ${escapeHtml(b.vehicle_id)}</span>
                                </td>
                                <td class="text-xs text-muted">${escapeHtml(b.pickup_date)} to ${escapeHtml(b.return_date)} (${b.total_days}d)</td>
                                <td class="fw-bold text-primary text-sm">&#8377;${Number(b.total_amount).toFixed(2)}</td>
                                <td>
                                    <span class="badge ${b.status === 'Returned' ? 'bg-success-light text-success' : b.status === 'Rented' ? 'bg-warning-light text-warning' : 'bg-secondary-subtle text-secondary'} rounded-pill px-2.5 py-1 text-xs">${escapeHtml(b.status)}</span>
                                    <span class="text-muted text-xs d-block">Payment: ${escapeHtml(b.payment_status || 'Not Required')}</span>
                                </td>
                                <td class="text-end">
                                    <button type="button" class="btn btn-outline-primary btn-sm rounded-pill px-3" onclick="openLookupReceipt(${idx})">
                                        <i class="fa-solid fa-receipt me-1"></i> Invoice
                                    </button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    } catch (err) {
        console.error('Lookup failed:', err);
        alertBox.textContent = 'Network error while searching bookings.';
        alertBox.classList.remove('d-none');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Search';
    }
}

function openLookupReceipt(index) {
    const b = lastLookupBookings[index];
    if (!b) return;

    const lookupModalEl = document.getElementById('lookupModal');
    const lookupModal = bootstrap.Modal.getInstance(lookupModalEl);
    const receipt = {
        booking_id: b.rental_id,
        customer_name: b.customer_name,
        customer_email: b.customer_email,
        vehicle_name: b.vehicle_name,
        vehicle_id: b.vehicle_id,
        vehicle_model: b.vehicle_model,
        rent_per_day: b.rent_per_day,
        pickup_date: b.pickup_date,
        return_date: b.return_date,
        total_days: b.total_days,
        total_amount: b.total_amount,
        payment_status: b.payment_status,
        payment_method: b.payment_method,
        provider_session_id: b.provider_session_id,
        provider_payment_id: b.provider_payment_id
    };
    if (lookupModal) {
        lookupModalEl.addEventListener('hidden.bs.modal', () => showInvoiceModal(receipt), { once: true });
        lookupModal.hide();
    } else {
        showInvoiceModal(receipt);
    }
}

// ==========================================
// NEWSLETTER & LEGAL MODAL HELPERS
// ==========================================
function initNewsletterForms() {
    document.querySelectorAll('.newsletter-form').forEach(form => {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const input = form.querySelector('.newsletter-email');
            const feedback = form.querySelector('.newsletter-feedback');
            const email = input.value.trim();

            feedback.className = 'newsletter-feedback small mt-2 text-muted';
            feedback.textContent = 'Subscribing...';

            try {
                const res = await fetch('/api/newsletter', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email })
                });
                const data = await res.json();
                if (!res.ok) {
                    feedback.className = 'newsletter-feedback small mt-2 text-danger';
                    feedback.textContent = data.error || 'Subscription failed.';
                    return;
                }
                feedback.className = 'newsletter-feedback small mt-2 text-success';
                feedback.textContent = data.message;
                if (!data.alreadySubscribed) input.value = '';
            } catch (err) {
                feedback.className = 'newsletter-feedback small mt-2 text-danger';
                feedback.textContent = 'Network error. Please try again.';
            }
        });
    });
}

function initLegalLinks() {
    const links = document.querySelectorAll('.legal-link');
    if (links.length === 0) return;

    const modalHtml = `
    <div class="modal fade" id="legalInfoModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered">
            <div class="modal-content border-0 rounded-4 shadow-lg">
                <div class="modal-header border-0 pb-0">
                    <h5 class="modal-title font-outfit fw-bold" id="legalInfoTitle"></h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <div class="modal-body text-muted small lh-lg" id="legalInfoBody"></div>
                <div class="modal-footer border-0 pt-0">
                    <button type="button" class="btn btn-primary btn-sm rounded-pill px-4" data-bs-dismiss="modal">Close</button>
                </div>
            </div>
        </div>
    </div>`;
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    const content = {
        privacy: {
            title: 'Privacy Policy',
            body: 'DriveEase collects only the details required to process your vehicle reservation and customer support inquiries (name, phone number, email address, and rental dates). Your records are stored securely in our local operations database and are never sold to third parties.'
        },
        terms: {
            title: 'Terms of Service',
            body: 'Renters must provide valid contact details and return vehicles on or before the agreed return date. Daily rates apply per calendar day (minimum 1 day). Vehicles remain the property of DriveEase Inc. and are covered by standard rental insurance during active bookings.'
        }
    };

    links.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const key = link.dataset.legal;
            const info = content[key] || content.terms;
            document.getElementById('legalInfoTitle').textContent = info.title;
            document.getElementById('legalInfoBody').textContent = info.body;
            bootstrap.Modal.getOrCreateInstance(document.getElementById('legalInfoModal')).show();
        });
    });
}
