// Content script that finds professor names and injects RMP ratings

class RMPInjector {
  constructor() {
    this.observerActive = false;
    this.processedCourses = new Set();
    this.init();
  }

  // Safely send message to background script (handles invalidated context)
  async sendMessage(message) {
    if (!chrome?.runtime?.id) {
      console.warn("[Extension] Context invalidated - please refresh the page");
      return null;
    }
    try {
      return await chrome.runtime.sendMessage(message);
    } catch (error) {
      if (error.message?.includes("Extension context invalidated")) {
        console.warn("[Extension] Context invalidated - please refresh the page");
        return null;
      }
      throw error;
    }
  }

  init() {
    // Wait for page to fully load
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => this.start());
    } else {
      this.start();
    }
  }

  start() {
    console.log("[RMP Extension] Starting...");
    this.findAndProcessProfessors();
    this.observePageChanges();
  }

  // Extract course info from nearby elements when processing a professor
  extractCourseFromContext(element) {
    // Walk up the DOM to find a container that might have course info
    let container = element.closest("article, .class-item, .course-item, [class*='class-'], [class*='course-']");
    if (!container) {
      container = element.parentElement?.parentElement?.parentElement?.parentElement;
    }
    if (!container) return null;

    // Look for course links like "AEROENG 2 001 - SEM 001" or text containing course codes
    const courseLinks = container.querySelectorAll("a[href*='class'], a[href*='course']");

    // Pattern: SUBJECT + NUMBER where NUMBER can start with letter (R4B, C127) or digit
    // Match: "COMPSCI 70", "AEROENG C127", "COLWRIT R4B", "MATH 53"
    // Exclude section types like SEM, LEC, DIS, LAB, REC
    const coursePattern = /\b([A-Z]{2,10})\s+([A-Z]?\d{1,3}[A-Z]{0,2})\b/;
    const sectionTypes = ['SEM', 'LEC', 'DIS', 'LAB', 'REC', 'IND', 'FLD', 'COL', 'GRP', 'TUT', 'WBL', 'WRK', 'VOL', 'SUP', 'STD', 'CLN', 'CON', 'DEM', 'INT', 'PRA', 'REA', 'THE', 'WOR'];

    // Helper to check if match is valid (not a section type)
    const isValidCourse = (match) => {
      if (!match) return false;
      const subject = match[1];
      return !sectionTypes.includes(subject);
    };

    for (const link of courseLinks) {
      const text = link.textContent.trim();
      const match = text.match(coursePattern);
      if (isValidCourse(match)) {
        return { subject: match[1], courseNumber: match[2] };
      }
    }

    // Also check headings and text content
    const headings = container.querySelectorAll("h1, h2, h3, h4, .course-title");
    for (const heading of headings) {
      const text = heading.textContent.trim();
      const match = text.match(coursePattern);
      if (isValidCourse(match)) {
        return { subject: match[1], courseNumber: match[2] };
      }
    }

    // Check the container text itself - find the FIRST valid course match
    const containerText = container.textContent;
    const allMatches = containerText.matchAll(new RegExp(coursePattern, 'g'));
    for (const match of allMatches) {
      if (isValidCourse(match)) {
        return { subject: match[1], courseNumber: match[2] };
      }
    }

    return null;
  }

  async fetchBerkeleyTimeGrade(subject, courseNumber, element, professorName = null) {
    try {
      const response = await this.sendMessage({
        action: "fetchBerkeleyTimeGrade",
        subject: subject,
        courseNumber: courseNumber,
        instructorName: professorName,
      });

      if (response && response.success && response.data.average !== null) {
        this.injectGradeBadge(element, response.data, subject, courseNumber);
      } else {
        console.log(`[BT Extension] No grade data for ${subject} ${courseNumber}`);
      }
    } catch (error) {
      console.error("[BT Extension] Error fetching grade:", error);
    }
  }

  injectGradeBadge(element, data, subject, courseNumber) {
    const { average } = data;

    // Find where to insert - after RMP badge if it exists, otherwise after element
    let insertAfter = element;
    const nextSibling = element.nextSibling;
    if (nextSibling && nextSibling.classList?.contains("rmp-badge")) {
      insertAfter = nextSibling;
    }

    // Check if grade badge already exists
    if (insertAfter.nextSibling?.classList?.contains("bt-grade-badge")) {
      return;
    }

    // Create grade badge
    const badge = document.createElement("a");
    badge.className = "bt-grade-badge";
    badge.href = `https://berkeleytime.com/grades?input=${encodeURIComponent(subject)}%3B${encodeURIComponent(courseNumber)}`;
    badge.target = "_blank";
    badge.rel = "noopener noreferrer";
    badge.title = `Average GPA: ${average.toFixed(2)}\nClick to view on BerkeleyTime`;

    // Color code based on GPA
    let gradeClass = "bt-grade-neutral";
    if (average >= 3.5) gradeClass = "bt-grade-good";
    else if (average >= 3.0) gradeClass = "bt-grade-average";
    else if (average >= 2.5) gradeClass = "bt-grade-below";
    else gradeClass = "bt-grade-poor";

    // Convert GPA to letter grade approximation
    const letterGrade = this.gpaToLetter(average);

    badge.innerHTML = `
      <span class="bt-grade-value ${gradeClass}">${average.toFixed(2)}</span>
      <span class="bt-grade-letter">${letterGrade}</span>
    `;

    // Insert after the RMP badge (or professor name if no RMP badge)
    insertAfter.parentNode.insertBefore(badge, insertAfter.nextSibling);
  }

  gpaToLetter(gpa) {
    if (gpa >= 3.85) return "A";
    if (gpa >= 3.5) return "A-";
    if (gpa >= 3.15) return "B+";
    if (gpa >= 2.85) return "B";
    if (gpa >= 2.5) return "B-";
    if (gpa >= 2.15) return "C+";
    if (gpa >= 1.85) return "C";
    if (gpa >= 1.5) return "C-";
    if (gpa >= 1.0) return "D";
    return "F";
  }

  getSchoolName() {
    // 1. Try to find school name in title (e.g. "University of California, Berkeley")
    const title = document.title;
    // Look for "University of ...", "... University", "... College"
    // Capture the phrase containing these keywords
    const schoolPattern =
      /([a-zA-Z\s&',]+(?:University|College|Institute|School)[a-zA-Z\s&',]*)/i;
    const match = title.match(schoolPattern);

    if (match) {
      // Clean up the match (remove "Class Search - ", "Welcome to ", etc if captured)
      // This is a naive heuristic but works for many standard titles
      let name = match[0].trim();
      // Remove common separators at the end if caught
      name = name.replace(/[-|:]$/, "").trim();
      if (name.length > 5 && name.length < 50) {
        console.log(`[RMP Extension] Detected school from title: ${name}`);
        return name;
      }
    }

    // 2. Fallback to hostname (e.g. "berkeley.edu" -> "berkeley")
    const hostname = window.location.hostname;
    const parts = hostname.split(".");
    if (parts.length >= 2) {
      // take the second to last part usually (berkeley.edu)
      // or just return the domain
      const domain = parts[parts.length - 2];
      if (domain && domain.length > 2 && domain !== "com" && domain !== "edu") {
        console.log(`[RMP Extension] Detected school from hostname: ${domain}`);
        return domain;
      }
    }

    return null;
  }

  findAndProcessProfessors() {
    let allElements = [];

    // --- STRATEGY 1: Berkeley/PeopleSoft (High Confidence) ---
    // Pattern: <i class='fas fa-user'></i><span class='ml-2'>Professor Name</span>
    const primaryElements = Array.from(
      document.querySelectorAll("i.fas.fa-user + span.ml-2")
    );
    allElements = allElements.concat(primaryElements);

    console.log(
      `[RMP Extension] Strategy 'Berkeley' found ${primaryElements.length} elements`
    );

    // --- STRATEGY 2: Table Column "Instructor" (Generic) ---
    // Works for many standard course catalogs
    const tableElements = this.scanTablesForInstructors();
    allElements = allElements.concat(tableElements);

    // --- STRATEGY 3: Label Text "Instructor:" (Generic) ---
    const labelElements = this.scanLabelsForInstructors();
    allElements = allElements.concat(labelElements);

    const detectedSchool = this.getSchoolName();

    // Deduplicate (in case multiple strategies find the same element)
    const uniqueElements = new Set(allElements);

    if (uniqueElements.size === 0) {
      // Debugging logic (preserved from original)
      console.log("[RMP Extension] Debug: No elements found via any strategy.");
      // ... (rest of original debug logic if needed, simplified here)
    }

    uniqueElements.forEach((element) => {
      // Basic validation: must have text content
      const professorName = element.textContent.trim();
      if (!professorName || professorName.length < 2) return;

      // Check if this specific element already has a badge sibling
      if (
        element.nextSibling &&
        (element.nextSibling.classList?.contains("rmp-badge") ||
          element.nextSibling.classList?.contains("rmp-loading"))
      ) {
        return;
      }

      console.log(`[RMP Extension] Processing: ${professorName}`);

      // Add loading indicator
      this.addLoadingIndicator(element);

      // Fetch rating from background script
      this.fetchRating(professorName, element, detectedSchool);
    });
  }

  scanTablesForInstructors() {
    const findings = [];
    const tables = document.querySelectorAll("table");

    tables.forEach((table) => {
      // Find the index of the "Instructor" column
      let instructorColIndex = -1;
      const headers = table.querySelectorAll("th");
      headers.forEach((th, index) => {
        const text = th.textContent.toLowerCase();
        if (
          text.includes("instructor") ||
          text.includes("professor") ||
          text.includes("teacher")
        ) {
          instructorColIndex = index;
        }
      });

      if (instructorColIndex !== -1) {
        // Iterate through rows
        const rows = table.querySelectorAll("tr");
        rows.forEach((row) => {
          const cells = row.querySelectorAll("td");
          if (cells.length > instructorColIndex) {
            const cell = cells[instructorColIndex];
            // Often the name is in a span or link inside the cell
            const nameContainer = cell.querySelector("span, a") || cell;
            findings.push(nameContainer);
          }
        });
      }
    });

    if (findings.length > 0)
      console.log(
        `[RMP Extension] Strategy 'Table' found ${findings.length} elements`
      );
    return findings;
  }

  scanLabelsForInstructors() {
    const findings = [];
    // Look for elements that might contain "Instructor:" label followed by a name
    // This is expensive, so limit scope if possible. For now, we search common containers.

    // Simplistic approach: specific classes often used for labels
    const candidates = document.querySelectorAll("div, span, p, li");
    candidates.forEach((el) => {
      // Heuristic: Text starts with "Instructor:"
      const text = el.textContent.trim();
      if (/^(Instructor|Professor|Teacher):\s*[A-Z]/.test(text)) {
        // Attempt to extract the name part.
        // Often it's in a child node, but if it's text-only: "Instructor: John Doe"
        // We might need to wrap the name in a span to inject the badge correctly.
        // For safety, we only return elements where we can clearly append.
        findings.push(el);
      }
    });

    return findings;
  }

  addLoadingIndicator(element) {
    const loader = document.createElement("span");
    loader.className = "rmp-loading";
    loader.textContent = "⏳";
    loader.style.marginLeft = "8px";
    element.parentNode.insertBefore(loader, element.nextSibling);
  }

  async fetchRating(professorName, element, schoolName) {
    try {
      // Send message to background script to fetch RMP data
      const response = await this.sendMessage({
        action: "fetchRMPRating",
        professorName: professorName,
        schoolName: schoolName, // Pass dynamically detected name
      });

      // Remove loading indicator
      const loader = element.nextSibling;
      if (loader && loader.className === "rmp-loading") {
        loader.remove();
      }

      // Handle invalidated context
      if (response === null) {
        return;
      }

      if (response && response.success) {
        this.injectRating(element, response.data);
      } else {
        console.log(`[RMP Extension] No rating found for ${professorName}`);
        this.injectNoRating(element);
      }

      // Also fetch BerkeleyTime grade for this professor's course
      const courseInfo = this.extractCourseFromContext(element);
      if (courseInfo) {
        console.log(`[BT Extension] Found course context: ${courseInfo.subject} ${courseInfo.courseNumber}`);
        this.fetchBerkeleyTimeGrade(courseInfo.subject, courseInfo.courseNumber, element, professorName);
      }
    } catch (error) {
      console.error("[RMP Extension] Error fetching rating:", error);
      const loader = element.nextSibling;
      if (loader && loader.className === "rmp-loading") {
        loader.remove();
      }
    }
  }

  injectRating(element, data) {
    const { rating, numRatings, professorId } = data;
    const rmpUrl = `https://www.ratemyprofessors.com/professor/${professorId}`;

    // Create rating badge
    const badge = document.createElement("a");
    badge.className = "rmp-badge";
    badge.href = rmpUrl;
    badge.target = "_blank";
    badge.rel = "noopener noreferrer";
    badge.title = `${rating}/5.0 based on ${numRatings} ratings\nClick to view on RateMyProfessors`;

    // Color code based on rating
    let ratingClass = "rmp-neutral";
    if (rating >= 4.0) ratingClass = "rmp-good";
    else if (rating >= 3.0) ratingClass = "rmp-average";
    else if (rating > 0) ratingClass = "rmp-poor";

    badge.innerHTML = `
      <span class="rmp-rating ${ratingClass}">${rating.toFixed(1)}</span>
      <span class="rmp-count">(${numRatings})</span>
    `;

    // Insert after professor name
    element.parentNode.insertBefore(badge, element.nextSibling);
  }

  injectNoRating(element) {
    const badge = document.createElement("span");
    badge.className = "rmp-badge rmp-no-data";
    badge.textContent = "N/A";
    badge.title = "No RateMyProfessors data available";
    element.parentNode.insertBefore(badge, element.nextSibling);
  }

  observePageChanges() {
    console.log("[RMP Extension] Starting global observer on document.body");

    // Watch the entire body for changes because the search results container
    // might be created dynamically (SPA behavior)
    const observer = new MutationObserver((mutations) => {
      // Basic debounce to avoid too many checks
      if (this.debounceTimer) {
        return;
      }

      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        this.findAndProcessProfessors();
      }, 1000);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    this.observerActive = true;
  }
}

// Initialize the injector
new RMPInjector();
