// Background service worker for fetching RMP data

// Listen for messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "fetchRMPRating") {
    handleFetchRating(request.professorName, request.schoolName)
      .then(sendResponse)
      .catch((error) => {
        console.error("[RMP Background] Error:", error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Will respond asynchronously
  }

  if (request.action === "fetchBerkeleyTimeGrade") {
    handleFetchBerkeleyTimeGrade(request.subject, request.courseNumber, request.instructorName)
      .then(sendResponse)
      .catch((error) => {
        console.error("[BT Background] Error:", error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Will respond asynchronously
  }
});

async function handleFetchRating(professorName, schoolName) {
  try {
    console.log(
      `[RMP Background] Fetching rating for ${professorName} at ${schoolName}`
    );

    // First, search for the professor
    const searchResults = await searchProfessor(professorName, schoolName);

    if (!searchResults || searchResults.length === 0) {
      return { success: false, message: "Professor not found" };
    }

    // Get the first result (most relevant)
    const professor = searchResults[0];

    return {
      success: true,
      data: {
        rating: professor.avgRating || 0,
        numRatings: professor.numRatings || 0,
        professorId: professor.legacyId || professor.id,
        firstName: professor.firstName,
        lastName: professor.lastName,
      },
    };
  } catch (error) {
    console.error("[RMP Background] Error in handleFetchRating:", error);
    return { success: false, error: error.message };
  }
}

async function searchProfessor(professorName, schoolName) {
  // Parse the professor name
  const nameParts = professorName.trim().split(" ");
  const firstName = nameParts[0];
  const lastName = nameParts.slice(1).join(" ");

  // Helper function to perform the GraphQL query
  const performSearch = async (searchText) => {
    const query = {
      query: `query NewSearchTeachersQuery($text: String!, $schoolID: ID) {
        newSearch {
          teachers(query: {text: $text, schoolID: $schoolID}) {
            edges {
              node {
                id
                legacyId
                firstName
                lastName
                avgRating
                numRatings
                school {
                  name
                  id
                }
              }
            }
          }
        }
      }`,
      variables: {
        text: searchText,
        // schoolID parameter removed to allow global search
      },
    };

    const response = await fetch("https://www.ratemyprofessors.com/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic dGVzdDp0ZXN0",
      },
      body: JSON.stringify(query),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    if (data.data && data.data.newSearch && data.data.newSearch.teachers) {
      return data.data.newSearch.teachers.edges.map((edge) => edge.node);
    }
    return [];
  };

  // Filtering function
  const filterMatches = (teachers) => {
    return teachers.filter((teacher) => {
      if (!teacher.school || !teacher.school.name) {
        return false;
      }
      const schoolNameLower = teacher.school.name.toLowerCase();
      const targetSchool = (schoolName || "berkeley").toLowerCase();

      // Simple fuzzy match: check if one includes the other
      // We strip special chars to help with "University of California, Berkeley" vs "University of California - Berkeley"
      const cleanSchoolName = schoolNameLower.replace(/[^a-z0-9]/g, "");
      const cleanTarget = targetSchool.replace(/[^a-z0-9]/g, "");

      const isSchoolMatch =
        cleanSchoolName.includes(cleanTarget) ||
        cleanTarget.includes(cleanSchoolName);

      // Loose name matching
      const teacherFullName =
        `${teacher.firstName} ${teacher.lastName}`.toLowerCase();
      const searchName = professorName.toLowerCase();

      const nameMatch =
        teacher.lastName.toLowerCase() === lastName.toLowerCase() ||
        teacherFullName.includes(searchName) ||
        searchName.includes(teacherFullName);

      return isSchoolMatch && nameMatch;
    });
  };

  try {
    // 1. Try strict search with full name first
    console.log(`[RMP Background] Searching for full name: ${professorName}`);
    let teachers = await performSearch(professorName);
    let matched = filterMatches(teachers);

    if (matched.length > 0) {
      console.log(`[RMP Background] Found match with full name search`);
      return matched;
    }

    // 2. If no match, try searching by LAST NAME ONLY
    // This helps if the middle name/initial causes the strict search to fail
    console.log(
      `[RMP Background] Full name search failed, trying last name: ${lastName}`
    );
    teachers = await performSearch(lastName);

    // For last name search, we need to be stricter about the first name matching locally
    matched = teachers.filter((teacher) => {
      if (!teacher.school || !teacher.school.name) {
        return false;
      }
      const schoolNameLower = teacher.school.name.toLowerCase();
      const targetSchool = (schoolName || "berkeley").toLowerCase();

      const cleanSchoolName = schoolNameLower.replace(/[^a-z0-9]/g, "");
      const cleanTarget = targetSchool.replace(/[^a-z0-9]/g, "");

      const isSchoolMatch =
        cleanSchoolName.includes(cleanTarget) ||
        cleanTarget.includes(cleanSchoolName);

      // Check first name match more strictly for this fallback
      // (e.g. Ensure "Scott" matches "Scott")
      const teacherFirstName = teacher.firstName.toLowerCase();
      const searchFirstName = firstName.toLowerCase();

      const firstNameMatch =
        teacherFirstName === searchFirstName ||
        teacherFirstName.startsWith(searchFirstName) ||
        searchFirstName.startsWith(teacherFirstName);

      const lastNameMatch =
        teacher.lastName.toLowerCase() === lastName.toLowerCase();

      return isSchoolMatch && lastNameMatch && firstNameMatch;
    });

    console.log(
      `[RMP Background] Fallback search found ${matched.length} matches`
    );
    return matched;
  } catch (error) {
    console.error("[RMP Background] Fetch error:", error);
    throw error;
  }
}

// ============= BerkeleyTime Grade Fetching =============

async function handleFetchBerkeleyTimeGrade(subject, courseNumber, instructorName) {
  try {
    console.log(`[BT Background] Fetching grade for ${subject} ${courseNumber}`);

    // Parse instructor name if provided
    let givenName = null;
    let familyName = null;
    if (instructorName) {
      const nameParts = instructorName.trim().split(" ");
      givenName = nameParts[0];
      familyName = nameParts.slice(1).join(" ");
    }

    const query = {
      operationName: "GetGradeDistribution",
      variables: {
        subject: subject,
        courseNumber: courseNumber,
        ...(givenName && { givenName }),
        ...(familyName && { familyName }),
      },
      query: `query GetGradeDistribution($year: Int, $semester: Semester, $sessionId: SessionIdentifier, $subject: String!, $courseNumber: CourseNumber!, $classNumber: ClassNumber, $familyName: String, $givenName: String) {
        grade(
          year: $year
          semester: $semester
          sessionId: $sessionId
          subject: $subject
          courseNumber: $courseNumber
          classNumber: $classNumber
          familyName: $familyName
          givenName: $givenName
        ) {
          average
          pnpPercentage
          distribution {
            letter
            percentage
            count
            __typename
          }
          __typename
        }
      }`,
    };

    const response = await fetch("https://berkeleytime.com/api/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/graphql-response+json,application/json",
      },
      body: JSON.stringify(query),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    if (data.data && data.data.grade) {
      const grade = data.data.grade;
      return {
        success: true,
        data: {
          average: grade.average,
          pnpPercentage: grade.pnpPercentage,
          distribution: grade.distribution,
        },
      };
    }

    return { success: false, message: "No grade data found" };
  } catch (error) {
    console.error("[BT Background] Error in handleFetchBerkeleyTimeGrade:", error);
    return { success: false, error: error.message };
  }
}

console.log("[RMP Extension] Background service worker loaded");
