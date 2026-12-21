(() => {
  const groups = {
    required: { name: 'Core Requirements', short: 'Core', credits: 68 },
    language: { name: 'Language Courses', short: 'Language', credits: 12 },
    major: { name: 'Major Electives', short: 'Major elective', credits: 24 },
    gened: { name: 'General Education', short: 'GenEd', credits: 12 },
    special: { name: 'Special General Education', short: 'Special GenEd', credits: 6 },
    free: { name: 'Free Electives', short: 'Free elective', credits: 6 },
    coop: { name: 'Field Experience', short: 'Co-op', credits: 8 },
  };

  const termNames = ['1', '2', 'Summer'];
  const terms = Array.from({ length: 12 }, (_, id) => ({
    id, year: Math.floor(id / 3) + 1, name: termNames[id % 3],
  }));

  const fixed = [
    [0, '2301107', 'Calculus I', 3],
    [0, '2301173', 'Programming', 4],
    [0, '2304121', 'Physics', 3],
    [0, '2304181', 'Physics Laboratory', 1],
    [0, '2303107', 'General Biology', 3],
    [0, '2303108', 'General Biology Laboratory', 1],
    [0, '5500111', 'Experiential English I', 3, 'language'],
    [1, '2301108', 'Calculus II', 3, 'required', ['2301107']],
    [1, '2301220', 'Mathematical Modeling', 3],
    [1, '2301260', 'Programming Techniques', 4, 'required', ['2301173']],
    [1, '2301180', 'Exploring Computer Science', 2],
    [1, '2302161', 'General Chemistry', 3],
    [1, '2302113', 'General Chemistry Laboratory', 1],
    [1, '5500112', 'Experiential English II', 3, 'language', ['5500111']],
    [3, '2301286', 'Probability and Statistics', 3, 'required', ['2301107']],
    [3, '2301230', 'Discrete Structures for Computer Science', 2, 'required', ['2301220']],
    [3, '2301265', 'Data Structures and Algorithms', 4, 'required', ['2301260']],
    [3, '2301274', 'Computer Systems', 3, 'required', ['2301260']],
    [4, '2301234', 'Linear Algebra I', 3, 'required', ['2301108']],
    [4, '2301266', 'Elementary Data Literacy', 3],
    [4, '2301375', 'Database Systems', 3, 'required', ['2301265']],
    [4, '2301275', 'Computer Networks', 3, 'required', ['2301265', '2301274']],
    [4, '5500204', 'English for Academic Purposes I', 3, 'language', ['5500112']],
    [6, '2301379', 'Theory of Computation', 3, 'required', ['2301230']],
    [6, '2301367', 'Software Engineering', 3, 'required', ['2301375']],
    [6, '2301371', 'Operating Systems', 3, 'required', ['2301274', '2301275']],
    [7, '2301360', 'Information Systems Management', 3, 'required', ['2301173']],
    [7, '5500496', 'Communication for Science and Technology', 3, 'language', ['5500204']],
    [7, '2301399', 'Project Proposal', 1, 'coop'],
    [7, '2300398', 'Pre-Cooperative Education', 1, 'coop'],
    [9, '2301498', 'Cooperative Education', 6, 'coop', ['2301399', '2300398']],
    [10, '2301480', 'Seminar in Computer Science', 1],
  ].map(([term, code, name, credits, group = 'required', prerequisites = []]) => ({ term, code, name, credits, group, prerequisites, id: `c-${code}` }));

  const slots = [
    [3, 'gened', 1], [3, 'gened', 2], [3, 'free', 1],
    [4, 'major', 1], [4, 'gened', 3],
    [6, 'major', 2], [6, 'major', 3], [6, 'major', 4], [6, 'free', 2],
    [7, 'major', 5], [7, 'major', 6], [7, 'major', 7], [7, 'gened', 4],
    [10, 'major', 8], [10, 'special', 1], [10, 'special', 2],
  ].map(([term, group, number]) => ({ term, group, name: `${groups[group].short} ${number}`, credits: 3, id: `s-${group}-${number}`, slot: true }));

  window.Curriculum = Object.freeze({
    groups, terms, courses: [...fixed, ...slots],
    source: 'https://www.math.sc.chula.ac.th/th/program/undergraduate/computer-science/current-students/',
    flowchart: 'https://drive.google.com/file/d/1mrOvIUYv_1EWPC4yVzjpcksJIOolpEMW/view?usp=sharing',
  });
})();
