/* ==========================================================
   Food Bank - parcel request and distribution process
   The form follows the three records used by the Food Bank
   Management System: Beneficiary, Parcel and Distribution.
   ========================================================== */

// Parcel stock, taken from the ParcelID table (ID, contents, expiry date).
var PARCEL_STOCK = [
  { parcelID: 1, contents: 'Maize meal, beans, cooking oil',      expiry: '2026-09-15' },
  { parcelID: 2, contents: 'Rice, canned vegetables, sugar',      expiry: '2026-10-01' },
  { parcelID: 3, contents: 'Bread, peanut butter, powdered milk', expiry: '2026-08-20' },
  { parcelID: 4, contents: 'Pasta, tinned fish, tea',             expiry: '2026-11-05' },
  { parcelID: 5, contents: 'Lentils, salt, soap, sanitary pads',  expiry: '2026-09-30' }
];

var MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
var EXPIRY_WARNING_DAYS = 14;      // warn when a parcel expires within two weeks
var PEOPLE_PER_PARCEL = 4;         // one parcel is planned for up to four people

// Records captured during this visit (they are shown in the distribution log).
var distributionLog = [];

/* ---------- helpers ---------- */

// Creates a Date from yyyy-mm-dd text stored in the parcel stock.
function dateFromStock(stockDate) {
  var parts = stockDate.split('-');
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

// Shows a Date as dd/MM/yyyy, the format used by the Food Bank app.
function formatDate(dateValue) {
  var day = String(dateValue.getDate()).padStart(2, '0');
  var month = String(dateValue.getMonth() + 1).padStart(2, '0');
  return day + '/' + month + '/' + dateValue.getFullYear();
}

// Builds one radio button per parcel in stock, so the list always matches the data.
function buildParcelOptions(parcelList) {
  var optionsHtml = '';
  for (var i = 0; i < parcelList.length; i++) {
    var parcel = parcelList[i];
    optionsHtml += '<label class="option">' +
      '<input type="radio" name="parcelChoice" value="' + parcel.parcelID + '">' +
      '<span><strong>Parcel ' + parcel.parcelID + '</strong> - ' + parcel.contents +
      '<small>Expiry date: ' + formatDate(dateFromStock(parcel.expiry)) + '</small></span></label>';
  }
  document.getElementById('parcelOptions').innerHTML = optionsHtml;
}

/* ---------- validation ---------- */

// Turns dd/MM/yyyy text into a Date. Returns null when the text is not a real date.
function parseDistributionDate(dateText) {
  var match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateText.trim());
  if (match === null) {
    return null;
  }
  var day = Number(match[1]);
  var month = Number(match[2]);
  var year = Number(match[3]);
  var parsedDate = new Date(year, month - 1, day);
  // 31/02/2026 would roll over into March, so check the parts still match.
  if (parsedDate.getDate() !== day || parsedDate.getMonth() !== month - 1 || year < 2000) {
    return null;
  }
  return parsedDate;
}

// Checks every field of the request. Returns a list of { field, message } problems;
// an empty list means the request is valid.
function validateRequest(formValues) {
  var problems = [];

  if (formValues.beneficiaryName.trim().length < 2 || !/^[A-Za-z][A-Za-z\s'\-]+$/.test(formValues.beneficiaryName.trim())) {
    problems.push({ field: 'beneficiaryName', message: 'Enter the beneficiary\'s full name (letters only).' });
  }
  if (!/^0\d{9}$/.test(formValues.contactNumber.replace(/\s/g, ''))) {
    problems.push({ field: 'contactNumber', message: 'Contact number must be 10 digits and start with 0.' });
  }
  if (formValues.address.trim().length < 5) {
    problems.push({ field: 'address', message: 'Enter the beneficiary\'s address.' });
  }
  if (isNaN(formValues.adults) || formValues.adults < 1) {
    problems.push({ field: 'adults', message: 'There must be at least 1 adult in the household.' });
  }
  if (isNaN(formValues.children) || formValues.children < 0) {
    problems.push({ field: 'children', message: 'Number of children cannot be negative.' });
  }
  if (parseDistributionDate(formValues.distributionDate) === null) {
    problems.push({ field: 'distributionDate', message: 'Enter a real date as dd/MM/yyyy, for example 10/09/2026.' });
  }
  if (formValues.parcelChoice === '') {
    problems.push({ field: 'parcelOptions', message: 'Select the food parcel to distribute.' });
  }
  if (formValues.collectionMethod === '') {
    problems.push({ field: 'collectionOptions', message: 'Select how the parcel will be received.' });
  }
  return problems;
}

/* ---------- calculations ---------- */

function calculateHouseholdSize(adults, children) {
  return adults + children;
}

// Rounds up so a household of 5 still receives 2 parcels.
function calculateParcelsRequired(householdSize) {
  return Math.ceil(householdSize / PEOPLE_PER_PARCEL);
}

// Adds up the points of every ticked need, plus one point for large households.
function calculatePriorityPoints(needPoints, householdSize) {
  var totalPoints = 0;
  for (var i = 0; i < needPoints.length; i++) {
    totalPoints += needPoints[i];
  }
  if (householdSize >= 6) {
    totalPoints += 1;
  }
  return totalPoints;
}

function getPriorityLevel(totalPoints) {
  if (totalPoints >= 5) {
    return 'High';
  } else if (totalPoints >= 3) {
    return 'Medium';
  }
  return 'Standard';
}

// Compares the parcel expiry date with the distribution date.
// Returns the days left and a status the page can act on.
function checkParcelExpiry(expiryDate, distributionDate) {
  var daysLeft = Math.round((expiryDate - distributionDate) / MILLISECONDS_PER_DAY);
  var status = 'ok';
  if (daysLeft < 0) {
    status = 'expired';
  } else if (daysLeft <= EXPIRY_WARNING_DAYS) {
    status = 'expiring';
  }
  return { daysLeft: daysLeft, status: status };
}

/* ---------- reading the form ---------- */

function getSelectedValue(radioName) {
  var chosen = document.querySelector('input[name="' + radioName + '"]:checked');
  return chosen === null ? '' : chosen.value;
}

// Collects the label and points of every ticked checkbox.
function getCheckedNeeds() {
  var needs = { labels: [], points: [] };
  var boxes = document.querySelectorAll('input[name="householdNeed"]:checked');
  for (var i = 0; i < boxes.length; i++) {
    needs.labels.push(boxes[i].dataset.label);
    needs.points.push(Number(boxes[i].value));
  }
  return needs;
}

/* ---------- showing results ---------- */

function clearHighlights() {
  var marked = document.querySelectorAll('.invalid');
  for (var i = 0; i < marked.length; i++) {
    marked[i].classList.remove('invalid');
  }
}

function showProblems(problems) {
  var listHtml = '';
  for (var i = 0; i < problems.length; i++) {
    listHtml += '<li>' + problems[i].message + '</li>';
    var badField = document.getElementById(problems[i].field);
    if (badField) { badField.classList.add('invalid'); }
  }
  var resultBox = document.getElementById('resultBox');
  resultBox.className = 'result-box error';
  resultBox.innerHTML = '<strong>Please fix the following:</strong><ul>' + listHtml + '</ul>';
}

// Draws the distribution log table and totals the parcels given out.
function renderLog(logEntries) {
  var rowsHtml = '';
  var totalParcels = 0;
  for (var i = 0; i < logEntries.length; i++) {
    var entry = logEntries[i];
    totalParcels += entry.parcelsRequired;
    rowsHtml += '<tr><td>' + entry.recordID + '</td><td>' + entry.name + '</td><td>Parcel ' + entry.parcelID +
      '</td><td>' + entry.parcelsRequired + '</td><td>' + entry.dateText + '</td><td>' + entry.priority + '</td></tr>';
  }
  if (rowsHtml === '') {
    rowsHtml = '<tr><td colspan="6">No distributions recorded yet.</td></tr>';
  }
  document.getElementById('logBody').innerHTML = rowsHtml;
  document.getElementById('logTotal').textContent =
    logEntries.length + ' record(s) - ' + totalParcels + ' parcel(s) in total';
}

/* ---------- main handlers ---------- */

// Runs when the form is submitted: validate, calculate, record and give feedback.
function submitRequest(event) {
  event.preventDefault();
  clearHighlights();

  var needs = getCheckedNeeds();
  var formValues = {
    beneficiaryName: document.getElementById('beneficiaryName').value,
    contactNumber: document.getElementById('contactNumber').value,
    address: document.getElementById('address').value,
    adults: parseInt(document.getElementById('adults').value, 10),
    children: parseInt(document.getElementById('children').value, 10),
    distributionDate: document.getElementById('distributionDate').value,
    parcelChoice: getSelectedValue('parcelChoice'),
    collectionMethod: getSelectedValue('collectionMethod')
  };

  var problems = validateRequest(formValues);
  if (problems.length > 0) {
    showProblems(problems);
    alert('The request could not be recorded. ' + problems.length + ' item(s) need your attention.');
    return;
  }

  // Look up the chosen parcel and make sure it is still safe to hand out.
  var chosenParcel = PARCEL_STOCK[Number(formValues.parcelChoice) - 1];
  var distributionDate = parseDistributionDate(formValues.distributionDate);
  var expiryCheck = checkParcelExpiry(dateFromStock(chosenParcel.expiry), distributionDate);

  if (expiryCheck.status === 'expired') {
    showProblems([{ field: 'parcelOptions', message: 'Parcel ' + chosenParcel.parcelID + ' expired on ' +
      formatDate(dateFromStock(chosenParcel.expiry)) + '. Choose another parcel or an earlier date.' }]);
    alert('This parcel had already expired on the chosen date, so it cannot be distributed.');
    return;
  }

  var householdSize = calculateHouseholdSize(formValues.adults, formValues.children);
  var parcelsRequired = calculateParcelsRequired(householdSize);
  var priorityPoints = calculatePriorityPoints(needs.points, householdSize);
  var priorityLevel = getPriorityLevel(priorityPoints);

  distributionLog.push({
    recordID: distributionLog.length + 1,
    name: formValues.beneficiaryName.trim(),
    parcelID: chosenParcel.parcelID,
    parcelsRequired: parcelsRequired,
    dateText: formatDate(distributionDate),
    priority: priorityLevel
  });

  var expiryNote = expiryCheck.status === 'expiring'
    ? '<p><strong>Note:</strong> this parcel expires in ' + expiryCheck.daysLeft + ' day(s). Hand it out first.</p>' : '';
  var resultBox = document.getElementById('resultBox');
  resultBox.className = 'result-box ok';
  resultBox.innerHTML = '<strong>Distribution recorded for ' + formValues.beneficiaryName.trim() + '</strong>' +
    '<ul class="summary-list">' +
    '<li><span>Record ID</span><span>' + distributionLog.length + '</span></li>' +
    '<li><span>Household size</span><span>' + householdSize + ' people</span></li>' +
    '<li><span>Parcels required</span><span>' + parcelsRequired + ' x Parcel ' + chosenParcel.parcelID + '</span></li>' +
    '<li><span>Contents</span><span>' + chosenParcel.contents + '</span></li>' +
    '<li><span>Received by</span><span>' + (formValues.collectionMethod === 'delivery' ? 'Delivery' : 'Collection') + '</span></li>' +
    '<li><span>Priority</span><span><span class="badge badge-' + priorityLevel.toLowerCase() + '">' + priorityLevel + ' (' + priorityPoints + ' pts)</span></span></li>' +
    '</ul>' + expiryNote;

  renderLog(distributionLog);
  alert('Success! Distribution record ' + distributionLog.length + ' was saved for ' + formValues.beneficiaryName.trim() + '.');
}

// Clears the form and the result panel (the log stays, like saved records).
function resetProcess() {
  clearHighlights();
  var resultBox = document.getElementById('resultBox');
  resultBox.className = 'result-box';
  resultBox.innerHTML = 'Complete the form and press <strong>Record distribution</strong> to see the result here.';
}

/* ---------- connect the page to the functions ---------- */
buildParcelOptions(PARCEL_STOCK);
renderLog(distributionLog);
document.getElementById('requestForm').addEventListener('submit', submitRequest);
document.getElementById('requestForm').addEventListener('reset', resetProcess);
