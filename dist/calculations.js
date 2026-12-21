(() => {
  const gradePoints = Object.freeze({ A: 4, 'B+': 3.5, B: 3, 'C+': 2.5, C: 2, 'D+': 1.5, D: 1, F: 0 });
  const grades = [...Object.keys(gradePoints), 'S', 'U', 'W', 'I', 'M', 'V'];
  const hasPoints = grade => Object.hasOwn(gradePoints, grade);
  const isPassed = grade => grade === 'S' || (hasPoints(grade) && gradePoints[grade] > 0);

  function gradeTotals(courses, field = 'grade') {
    let credits = 0;
    let points = 0;
    for (const course of courses) {
      const grade = course[field];
      if (!hasPoints(grade)) continue;
      credits += course.credits;
      points += course.credits * gradePoints[grade];
    }
    return { credits, points, average: credits > 0 ? points / credits : null };
  }

  function progress(courses, requirements) {
    const categories = Object.fromEntries(Object.keys(requirements).map(key => [key, 0]));
    const counted = new Set();
    const passed = courses.filter(course => isPassed(course.grade)).sort((a, b) => a.term - b.term);
    for (const course of passed) {
      if (!Object.hasOwn(categories, course.group) || counted.has(course.code)) continue;
      categories[course.group] += course.credits;
      counted.add(course.code);
    }
    const accepted = Object.entries(categories).reduce((total, [group, credits]) => total + Math.min(credits, requirements[group]), 0);
    return { categories, accepted };
  }

  function forecast(actual, hypothetical, futureCredits, target) {
    const credits = actual.credits + hypothetical.credits;
    const points = actual.points + hypothetical.points;
    return {
      projected: credits > 0 ? points / credits : null,
      needed: futureCredits > 0 ? Math.max(0, (target * (credits + futureCredits) - points) / futureCredits) : null,
      maximum: credits + futureCredits > 0 ? (points + futureCredits * 4) / (credits + futureCredits) : null,
    };
  }

  function scoreTotals(rows, threshold) {
    let totalWeight = 0;
    let completedWeight = 0;
    let earned = 0;
    let valid = true;
    for (const row of rows) {
      const weight = Number(row.weight);
      const max = Number(row.max);
      const score = Number(row.score);
      totalWeight += weight;
      if (weight < 0 || max <= 0 || !Number.isFinite(weight + max) || (row.score !== '' && (!Number.isFinite(score) || score < 0 || score > max))) {
        valid = false;
        continue;
      }
      if (row.score === '') continue;
      completedWeight += weight;
      earned += score / max * weight;
    }
    const remaining = Math.max(0, 100 - completedWeight);
    const needed = Math.max(0, threshold - earned);
    return { totalWeight, earned, remaining, needed, valid, possible: needed <= remaining + 1e-9 };
  }

  function minute(time) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
    return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  }

  function overlaps(first, second) {
    return minute(first.start) < minute(second.end) && minute(second.start) < minute(first.end);
  }

  function findConflicts(items, key, groupKey) {
    const times = items.flatMap(course => (course[key] || []).map((slot, index) => ({ ...slot, id: course.id, index, name: course.name })));
    return times.flatMap((slot, index) => times.slice(index + 1).filter(other => slot[groupKey] === other[groupKey] && overlaps(slot, other)).map(other => [slot, other]));
  }

  function placeMeetings(entries) {
    const laneEnds = [];
    const meetings = [...entries].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)).map(entry => {
      const available = laneEnds.findIndex(end => end <= entry.start);
      const lane = available === -1 ? laneEnds.length : available;
      laneEnds[lane] = entry.end;
      return { ...entry, lane };
    });
    return { meetings, lanes: Math.max(laneEnds.length, 1) };
  }

  const api = { gradePoints, grades, isPassed, gradeTotals, progress, forecast, scoreTotals, minute, findConflicts, placeMeetings };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.PlannerMath = api;
})();
