(function () {
  "use strict";

  const STORAGE_KEY = "megamp_warranty_claims_v2";
  const STATUS_ORDER = ["New", "Inspection", "Approved", "Rejected"];

  // Allowed stage transitions: terminal statuses map to an empty array
  const TRANSITIONS = {
    New: ["Inspection"],
    Inspection: ["Approved", "Rejected"],
    Approved: [],
    Rejected: []
  };

  // 15 realistic sample claims (single source template for initial & reset state)
  const INITIAL_CLAIMS = [
    { claimNo: "WC-1001", serial: "MB12-240518-0042", model: "MB-12V-100Ah", city: "Mysuru", date: "2026-11-22", status: "Inspection" },
    { claimNo: "WC-1002", serial: "MB12-240602-0118", model: "MB-12V-150Ah", city: "Bengaluru", date: "2026-11-24", status: "New" },
    { claimNo: "WC-1003", serial: "MB24-240415-0089", model: "MB-24V-200Ah", city: "Chennai", date: "2026-11-25", status: "Approved", closedDate: "2026-11-27" },
    { claimNo: "WC-1004", serial: "MB12-240711-0204", model: "MB-12V-100Ah", city: "Pune", date: "2026-11-26", status: "Rejected", closedDate: "2026-11-29", rejectionReason: "Deep discharge sulfation from improper charging." },
    { claimNo: "WC-1005", serial: "MB48-240819-0017", model: "MB-48V-100Ah", city: "Hyderabad", date: "2026-11-27", status: "Inspection" },
    { claimNo: "WC-1006", serial: "MB12-240903-0311", model: "MB-12V-150Ah", city: "Kochi", date: "2026-11-28", status: "New" },
    { claimNo: "WC-1007", serial: "MB24-240529-0155", model: "MB-24V-150Ah", city: "Coimbatore", date: "2026-11-29", status: "Approved", closedDate: "2026-12-01" },
    { claimNo: "WC-1008", serial: "MB12-241004-0402", model: "MB-12V-100Ah", city: "Mysuru", date: "2026-12-01", status: "Inspection" },
    { claimNo: "WC-1009", serial: "MB48-240721-0063", model: "MB-48V-100Ah", city: "Ahmedabad", date: "2026-12-02", status: "New" },
    { claimNo: "WC-1010", serial: "MB12-240812-0279", model: "MB-12V-200Ah", city: "Bengaluru", date: "2026-12-03", status: "Rejected", closedDate: "2026-12-05", rejectionReason: "External terminal corrosion and cracked housing." },
    { claimNo: "WC-1011", serial: "MB24-240914-0094", model: "MB-24V-200Ah", city: "Jaipur", date: "2026-12-04", status: "Inspection" },
    { claimNo: "WC-1012", serial: "MB12-241019-0512", model: "MB-12V-100Ah", city: "Mangaluru", date: "2026-12-05", status: "New" },
    { claimNo: "WC-1013", serial: "MB12-240630-0188", model: "MB-12V-150Ah", city: "Nagpur", date: "2026-12-05", status: "Approved", closedDate: "2026-12-06" },
    { claimNo: "WC-1014", serial: "MB48-241101-0029", model: "MB-48V-100Ah", city: "Surat", date: "2026-12-06", status: "Inspection" },
    { claimNo: "WC-1015", serial: "MB12-241115-0601", model: "MB-12V-100Ah", city: "Hubballi", date: "2026-12-07", status: "New" }
  ];

  // Application state (claims array is the single source of truth)
  let claims = [];
  let searchQuery = "";
  let activeStatus = "All";
  let sortState = { key: "claimNo", dir: "asc" };
  let selectedClaimNo = null;
  let pendingDecision = null;

  // DOM references
  const summaryCardsEl = document.getElementById("summaryCards");
  const filterPillsEl = document.getElementById("filterPills");
  const searchInputEl = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const tableBodyEl = document.getElementById("claimsTableBody");
  const emptyStateEl = document.getElementById("emptyState");
  const resultsCountEl = document.getElementById("resultsCount");

  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const detailDrawer = document.getElementById("detailDrawer");
  const drawerTitle = document.getElementById("drawerTitle");
  const drawerBody = document.getElementById("drawerBody");
  const drawerFooter = document.getElementById("drawerFooter");
  const closeDrawerBtn = document.getElementById("closeDrawerBtn");

  const confirmModal = document.getElementById("confirmModal");
  const modalTitle = document.getElementById("modalTitle");
  const modalMessage = document.getElementById("modalMessage");
  const reasonFieldGroup = document.getElementById("reasonFieldGroup");
  const rejectionReasonInput = document.getElementById("rejectionReasonInput");
  const reasonError = document.getElementById("reasonError");
  const modalCancelBtn = document.getElementById("modalCancelBtn");
  const modalConfirmBtn = document.getElementById("modalConfirmBtn");

  const docModal = document.getElementById("docModal");
  const docModalTitle = document.getElementById("docModalTitle");
  const docExternalLink = document.getElementById("docExternalLink");
  const docFrame = document.getElementById("docFrame");
  const docCloseBtn = document.getElementById("docCloseBtn");

  // Create a clean copy of initial claims with default history entries
  function buildInitialClaims() {
    return INITIAL_CLAIMS.map(function (item) {
      const history = [
        { status: "New", timestamp: item.date + " 09:30", note: "Claim registered" }
      ];
      if (item.status !== "New") {
        history.push({ status: "Inspection", timestamp: item.date + " 14:15", note: "Assigned for bench test" });
      }
      const endDate = item.closedDate || item.date;
      if (item.status === "Approved") {
        history.push({ status: "Approved", timestamp: endDate + " 17:40", note: "Verified manufacturing defect" });
      } else if (item.status === "Rejected") {
        history.push({ status: "Rejected", timestamp: endDate + " 17:40", note: item.rejectionReason || "Rejected after inspection" });
      }
      return {
        claimNo: item.claimNo,
        serial: item.serial,
        model: item.model,
        city: item.city,
        date: item.date,
        closedDate: item.closedDate || "",
        status: item.status,
        rejectionReason: item.rejectionReason || "",
        history: history
      };
    });
  }

  function loadClaims() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      // Ignore storage errors (e.g. private browsing or file:// restrictions)
    }
    return buildInitialClaims();
  }

  function saveClaims() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(claims));
    } catch (err) {
      // Safe no-op if storage is unavailable
    }
  }

  function normalizeText(value) {
    return String(value || "").toLowerCase().replace(/\s+/g, "");
  }

  function formatTodayDate() {
    const now = new Date();
    const pad = function (n) { return String(n).padStart(2, "0"); };
    return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  }

  function formatNowTimestamp() {
    const now = new Date();
    const pad = function (n) { return String(n).padStart(2, "0"); };
    return formatTodayDate() + " " + pad(now.getHours()) + ":" + pad(now.getMinutes());
  }

  function parseLocalDate(dateStr) {
    const parts = String(dateStr).split("-");
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  // Returns days elapsed: until today for pending claims, or until closedDate for closed claims
  function getDaysCount(claim) {
    const raised = parseLocalDate(claim.date);
    let end;
    if ((claim.status === "Approved" || claim.status === "Rejected") && claim.closedDate) {
      end = parseLocalDate(claim.closedDate);
    } else {
      const now = new Date();
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }
    return Math.max(0, Math.floor((end - raised) / 86400000));
  }

  function isClosedStatus(status) {
    return status === "Approved" || status === "Rejected";
  }

  function getFiltered() {
    const query = normalizeText(searchQuery);
    const filtered = claims.filter(function (claim) {
      const matchesStatus = activeStatus === "All" || claim.status === activeStatus;
      if (!matchesStatus) return false;
      if (!query) return true;
      return (
        normalizeText(claim.claimNo).includes(query) ||
        normalizeText(claim.serial).includes(query)
      );
    });

    // Sort filtered results without mutating the source array
    return filtered.slice().sort(function (a, b) {
      let cmp = 0;
      if (sortState.key === "claimNo" || sortState.key === "date") {
        cmp = a[sortState.key].localeCompare(b[sortState.key]);
      } else if (sortState.key === "daysOpen") {
        cmp = getDaysCount(a) - getDaysCount(b);
      }
      return sortState.dir === "asc" ? cmp : -cmp;
    });
  }

  function createBadge(status) {
    const span = document.createElement("span");
    span.className = "badge badge-" + status.toLowerCase();
    span.textContent = status;
    return span;
  }

  function renderCards() {
    const counts = { All: claims.length, New: 0, Inspection: 0, Approved: 0, Rejected: 0 };
    claims.forEach(function (c) {
      if (Object.prototype.hasOwnProperty.call(counts, c.status)) {
        counts[c.status] += 1;
      }
    });

    const cardDefs = [
      { key: "All", label: "Total Claims", dotClass: "dot-all" },
      { key: "New", label: "New", dotClass: "dot-new" },
      { key: "Inspection", label: "Inspection", dotClass: "dot-inspection" },
      { key: "Approved", label: "Approved", dotClass: "dot-approved" },
      { key: "Rejected", label: "Rejected", dotClass: "dot-rejected" }
    ];

    summaryCardsEl.textContent = "";
    cardDefs.forEach(function (def) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "card" + (activeStatus === def.key ? " is-active" : "");
      btn.setAttribute("aria-pressed", String(activeStatus === def.key));
      btn.dataset.status = def.key;

      const labelEl = document.createElement("div");
      labelEl.className = "card-label";

      const labelText = document.createElement("span");
      labelText.textContent = def.label;

      const dot = document.createElement("span");
      dot.className = "card-dot " + def.dotClass;
      dot.setAttribute("aria-hidden", "true");

      labelEl.appendChild(labelText);
      labelEl.appendChild(dot);

      const valueEl = document.createElement("div");
      valueEl.className = "card-value";
      valueEl.textContent = String(counts[def.key]);

      btn.appendChild(labelEl);
      btn.appendChild(valueEl);
      summaryCardsEl.appendChild(btn);
    });
  }

  function renderFilterPills() {
    const statuses = ["All"].concat(STATUS_ORDER);
    filterPillsEl.textContent = "";
    statuses.forEach(function (status) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pill" + (activeStatus === status ? " is-active" : "");
      btn.setAttribute("aria-pressed", String(activeStatus === status));
      btn.dataset.status = status;
      btn.textContent = status;
      filterPillsEl.appendChild(btn);
    });
  }

  function renderSortIndicators() {
    const indicators = document.querySelectorAll(".sort-indicator");
    indicators.forEach(function (el) {
      const key = el.dataset.indicator;
      if (key === sortState.key) {
        el.textContent = sortState.dir === "asc" ? "▲" : "▼";
      } else {
        el.textContent = "";
      }
    });
  }

  function buildActionButtons(claim) {
    const allowed = TRANSITIONS[claim.status] || [];
    if (allowed.length === 0) {
      const closed = document.createElement("span");
      closed.className = "closed-label";
      closed.textContent = "Closed";
      return closed;
    }

    const wrap = document.createElement("div");
    wrap.className = "actions-cell";

    allowed.forEach(function (nextStatus) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.claimNo = claim.claimNo;
      btn.dataset.nextStatus = nextStatus;

      if (nextStatus === "Inspection") {
        btn.className = "btn btn-sm btn-primary";
        btn.textContent = "Start Inspection";
      } else if (nextStatus === "Approved") {
        btn.className = "btn btn-sm btn-approve";
        btn.textContent = "Approve";
      } else if (nextStatus === "Rejected") {
        btn.className = "btn btn-sm btn-reject";
        btn.textContent = "Reject";
      }
      wrap.appendChild(btn);
    });

    return wrap;
  }

  function renderTable() {
    const rows = getFiltered();
    tableBodyEl.textContent = "";
    resultsCountEl.textContent = "Showing " + rows.length + " of " + claims.length + " claims";

    if (rows.length === 0) {
      emptyStateEl.hidden = false;
      return;
    }
    emptyStateEl.hidden = true;

    rows.forEach(function (claim) {
      const tr = document.createElement("tr");
      tr.tabIndex = 0;
      tr.dataset.claimNo = claim.claimNo;
      tr.setAttribute("aria-label", "View details for claim " + claim.claimNo);

      const tdClaim = document.createElement("td");
      tdClaim.className = "mono claim-link";
      tdClaim.textContent = claim.claimNo;

      const tdSerial = document.createElement("td");
      tdSerial.className = "mono";
      tdSerial.textContent = claim.serial;

      const tdModel = document.createElement("td");
      tdModel.textContent = claim.model;

      const tdCity = document.createElement("td");
      tdCity.textContent = claim.city;

      const tdDate = document.createElement("td");
      tdDate.className = "mono";
      tdDate.textContent = claim.date;

      const tdDays = document.createElement("td");
      const days = getDaysCount(claim);
      const closed = isClosedStatus(claim.status);
      const daysBadge = document.createElement("span");
      daysBadge.className = "days-badge" + (!closed && days > 7 ? " is-overdue" : "");
      daysBadge.textContent = closed ? days + "d (closed)" : days + "d";
      tdDays.appendChild(daysBadge);

      const tdStatus = document.createElement("td");
      tdStatus.appendChild(createBadge(claim.status));

      const tdAction = document.createElement("td");
      tdAction.appendChild(buildActionButtons(claim));

      tr.appendChild(tdClaim);
      tr.appendChild(tdSerial);
      tr.appendChild(tdModel);
      tr.appendChild(tdCity);
      tr.appendChild(tdDate);
      tr.appendChild(tdDays);
      tr.appendChild(tdStatus);
      tr.appendChild(tdAction);

      tableBodyEl.appendChild(tr);
    });
  }

  function render() {
    renderCards();
    renderFilterPills();
    renderSortIndicators();
    renderTable();
    if (selectedClaimNo) {
      renderDrawer(selectedClaimNo);
    }
  }

  function updateStatus(claimNo, nextStatus, reason) {
    const claim = claims.find(function (c) { return c.claimNo === claimNo; });
    if (!claim) return;

    const allowed = TRANSITIONS[claim.status] || [];
    if (allowed.indexOf(nextStatus) === -1) return;

    claim.status = nextStatus;
    if (isClosedStatus(nextStatus)) {
      claim.closedDate = formatTodayDate();
    }
    if (nextStatus === "Rejected" && reason) {
      claim.rejectionReason = reason;
    }

    const note = nextStatus === "Inspection"
      ? "Moved to bench inspection"
      : nextStatus === "Approved"
        ? "Warranty replacement approved"
        : reason || "Rejected";

    claim.history.push({
      status: nextStatus,
      timestamp: formatNowTimestamp(),
      note: note
    });

    saveClaims();
    render();
  }

  function requestStatusChange(claimNo, nextStatus) {
    if (nextStatus === "Inspection") {
      updateStatus(claimNo, nextStatus);
      return;
    }
    // Require explicit confirmation before finalizing Approve or Reject
    pendingDecision = { claimNo: claimNo, nextStatus: nextStatus };
    const isReject = nextStatus === "Rejected";

    modalTitle.textContent = isReject ? "Confirm Rejection" : "Confirm Approval";
    modalMessage.textContent = "Are you sure you want to mark claim " + claimNo + " as " + nextStatus + "? This action is final.";
    reasonFieldGroup.hidden = !isReject;
    rejectionReasonInput.value = "";
    reasonError.textContent = "";

    modalConfirmBtn.className = "btn " + (isReject ? "btn-reject" : "btn-approve");
    modalConfirmBtn.textContent = isReject ? "Reject Claim" : "Approve Claim";

    confirmModal.classList.add("open");
    if (isReject) {
      rejectionReasonInput.focus();
    } else {
      modalConfirmBtn.focus();
    }
  }

  function closeConfirmModal() {
    confirmModal.classList.remove("open");
    pendingDecision = null;
  }

  function openDocModal(title, src) {
    docModalTitle.textContent = title;
    docExternalLink.href = src;
    docFrame.src = src;
    docModal.classList.add("open");
    docCloseBtn.focus();
  }

  function closeDocModal() {
    docModal.classList.remove("open");
    docFrame.src = "about:blank";
  }

  function renderDrawer(claimNo) {
    const claim = claims.find(function (c) { return c.claimNo === claimNo; });
    if (!claim) {
      closeDrawer();
      return;
    }

    drawerTitle.textContent = "Claim " + claim.claimNo;
    drawerBody.textContent = "";

    const grid = document.createElement("div");
    grid.className = "detail-grid";

    const days = getDaysCount(claim);
    const closed = isClosedStatus(claim.status);
    const fields = [
      { label: "Serial Number", value: claim.serial },
      { label: "Battery Model", value: claim.model },
      { label: "City", value: claim.city },
      { label: "Raised Date", value: claim.date },
      { label: "Current Status", value: claim.status },
      { label: closed ? "Resolution Time" : "Days Open", value: days + " days" + (closed ? " (Closed)" : "") }
    ];

    fields.forEach(function (f) {
      const item = document.createElement("div");
      item.className = "detail-item";

      const lbl = document.createElement("label");
      lbl.textContent = f.label;

      const val = document.createElement("span");
      val.textContent = f.value;

      item.appendChild(lbl);
      item.appendChild(val);
      grid.appendChild(item);
    });

    drawerBody.appendChild(grid);

    if (claim.status === "Rejected" && claim.rejectionReason) {
      const reasonBox = document.createElement("div");
      reasonBox.className = "reason-box";
      const strong = document.createElement("strong");
      strong.textContent = "Rejection Reason";
      const text = document.createElement("div");
      text.textContent = claim.rejectionReason;
      reasonBox.appendChild(strong);
      reasonBox.appendChild(text);
      drawerBody.appendChild(reasonBox);
    }

    const histTitle = document.createElement("h3");
    histTitle.className = "section-title";
    histTitle.textContent = "Status History";
    drawerBody.appendChild(histTitle);

    const ul = document.createElement("ul");
    ul.className = "timeline";
    claim.history.forEach(function (entry) {
      const li = document.createElement("li");

      const title = document.createElement("div");
      title.className = "timeline-title";
      title.textContent = entry.status;

      const time = document.createElement("div");
      time.className = "timeline-time";
      time.textContent = entry.timestamp;

      const note = document.createElement("div");
      note.className = "timeline-note";
      note.textContent = entry.note;

      li.appendChild(title);
      li.appendChild(time);
      li.appendChild(note);
      ul.appendChild(li);
    });
    drawerBody.appendChild(ul);

    drawerFooter.textContent = "";
    drawerFooter.appendChild(buildActionButtons(claim));
  }

  function openDrawer(claimNo) {
    selectedClaimNo = claimNo;
    renderDrawer(claimNo);
    drawerBackdrop.classList.add("open");
    detailDrawer.classList.add("open");
    closeDrawerBtn.focus();
  }

  function closeDrawer() {
    selectedClaimNo = null;
    drawerBackdrop.classList.remove("open");
    detailDrawer.classList.remove("open");
  }

  function exportCsv() {
    const rows = getFiltered();
    const escapeCsv = function (val) {
      const s = String(val == null ? "" : val);
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const headers = [
      "Claim No",
      "Serial Number",
      "Model",
      "City",
      "Raised Date",
      "Closed Date",
      "Days",
      "Status",
      "Rejection Reason"
    ];
    const lines = [headers.map(escapeCsv).join(",")];

    rows.forEach(function (c) {
      // Prefix dates with a space so Excel treats them as text instead 
      const raisedText = " " + c.date;
      const closedText = c.closedDate ? " " + c.closedDate : "-";
      lines.push([
        c.claimNo,
        c.serial,
        c.model,
        c.city,
        raisedText,
        closedText,
        getDaysCount(c),
        c.status,
        c.rejectionReason || ""
      ].map(escapeCsv).join(","));
    });

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "megamp-warranty-claims.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function setStatusFilter(status) {
    activeStatus = status;
    render();
  }

  function clearFilters() {
    searchQuery = "";
    searchInputEl.value = "";
    clearSearchBtn.classList.remove("visible");
    activeStatus = "All";
    render();
  }

  // Event Listeners
  summaryCardsEl.addEventListener("click", function (e) {
    const card = e.target.closest(".card");
    if (!card) return;
    const status = card.dataset.status;
    setStatusFilter(activeStatus === status && status !== "All" ? "All" : status);
  });

  filterPillsEl.addEventListener("click", function (e) {
    const pill = e.target.closest(".pill");
    if (!pill) return;
    setStatusFilter(pill.dataset.status);
  });

  searchInputEl.addEventListener("input", function () {
    searchQuery = searchInputEl.value;
    clearSearchBtn.classList.toggle("visible", searchQuery.length > 0);
    renderTable();
  });

  clearSearchBtn.addEventListener("click", function () {
    searchQuery = "";
    searchInputEl.value = "";
    clearSearchBtn.classList.remove("visible");
    renderTable();
    searchInputEl.focus();
  });

  document.getElementById("clearFiltersBtn").addEventListener("click", clearFilters);

  document.querySelector("thead").addEventListener("click", function (e) {
    const btn = e.target.closest(".sort-btn");
    if (!btn) return;
    const key = btn.dataset.sort;
    if (sortState.key === key) {
      sortState.dir = sortState.dir === "asc" ? "desc" : "asc";
    } else {
      sortState.key = key;
      sortState.dir = "asc";
    }
    renderSortIndicators();
    renderTable();
  });

  tableBodyEl.addEventListener("click", function (e) {
    const actionBtn = e.target.closest("button[data-next-status]");
    if (actionBtn) {
      e.stopPropagation();
      requestStatusChange(actionBtn.dataset.claimNo, actionBtn.dataset.nextStatus);
      return;
    }
    const row = e.target.closest("tr[data-claim-no]");
    if (row) {
      openDrawer(row.dataset.claimNo);
    }
  });

  tableBodyEl.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      const row = e.target.closest("tr[data-claim-no]");
      if (row && e.target === row) {
        e.preventDefault();
        openDrawer(row.dataset.claimNo);
      }
    }
  });

  drawerFooter.addEventListener("click", function (e) {
    const actionBtn = e.target.closest("button[data-next-status]");
    if (actionBtn) {
      requestStatusChange(actionBtn.dataset.claimNo, actionBtn.dataset.nextStatus);
    }
  });

  closeDrawerBtn.addEventListener("click", closeDrawer);
  drawerBackdrop.addEventListener("click", closeDrawer);

  modalCancelBtn.addEventListener("click", closeConfirmModal);
  confirmModal.addEventListener("click", function (e) {
    if (e.target === confirmModal) closeConfirmModal();
  });

  modalConfirmBtn.addEventListener("click", function () {
    if (!pendingDecision) return;
    const reason = rejectionReasonInput.value.trim();
    if (pendingDecision.nextStatus === "Rejected" && !reason) {
      reasonError.textContent = "Please enter a reason before rejecting this claim.";
      rejectionReasonInput.focus();
      return;
    }
    updateStatus(pendingDecision.claimNo, pendingDecision.nextStatus, reason);
    closeConfirmModal();
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (docModal.classList.contains("open")) {
        closeDocModal();
      } else if (confirmModal.classList.contains("open")) {
        closeConfirmModal();
      } else if (detailDrawer.classList.contains("open")) {
        closeDrawer();
      }
    }
  });

  document.getElementById("openProposalBtn").addEventListener("click", function () {
    openDocModal("Backend Architecture Proposal (proposal.pdf)", "./proposal.pdf");
  });

  document.getElementById("openNotesBtn").addEventListener("click", function () {
    openDocModal("Project Notes & Roadmap (notes.txt)", "./notes.txt");
  });

  docCloseBtn.addEventListener("click", closeDocModal);
  docModal.addEventListener("click", function (e) {
    if (e.target === docModal) closeDocModal();
  });

  document.getElementById("exportCsvBtn").addEventListener("click", exportCsv);

  document.getElementById("resetDemoBtn").addEventListener("click", function () {
    claims = buildInitialClaims();
    saveClaims();
    clearFilters();
    closeDrawer();
  });

  // Initialize dashboard
  claims = loadClaims();
  render();
})();
