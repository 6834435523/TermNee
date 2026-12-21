(() => {
  const faculties = {
    agriculture: 'คณะเกษตรศาสตร์บูรณาการ (เดิมสำนักวิชาทรัพยากรการเกษตร)',
    'allied-health': 'คณะสหเวชศาสตร์',
    architecture: 'คณะสถาปัตยกรรมศาสตร์',
    arts: 'คณะอักษรศาสตร์',
    commerce: 'คณะพาณิชยศาสตร์และการบัญชี',
    communications: 'คณะนิเทศศาสตร์',
    dentistry: 'คณะทันตแพทยศาสตร์',
    economics: 'คณะเศรษฐศาสตร์',
    education: 'คณะครุศาสตร์',
    engineering: 'คณะวิศวกรรมศาสตร์',
    'fine-arts': 'คณะศิลปกรรมศาสตร์',
    law: 'คณะนิติศาสตร์',
    medicine: 'คณะแพทยศาสตร์',
    nursing: 'คณะพยาบาลศาสตร์',
    pharmacy: 'คณะเภสัชศาสตร์',
    'political-science': 'คณะรัฐศาสตร์',
    psychology: 'คณะจิตวิทยา',
    science: 'คณะวิทยาศาสตร์',
    'sports-science': 'คณะวิทยาศาสตร์การกีฬา',
    veterinary: 'คณะสัตวแพทยศาสตร์',
  };

  const otherUnits = {
    'integrated-innovation': 'สถาบันนวัตกรรมบูรณาการ',
    population: 'วิทยาลัยประชากรศาสตร์',
    'public-health': 'วิทยาลัยวิทยาศาสตร์สาธารณสุข',
    petroleum: 'วิทยาลัยปิโตรเลียมและปิโตรเคมี',
    graduate: 'บัณฑิตวิทยาลัย',
    sasin: 'สถาบันบัณฑิตบริหารธุรกิจ ศศินทร์',
    other: 'หน่วยงานอื่น',
  };

  window.ChulaUnits = { faculties, otherUnits, directory: 'https://www.reg.chula.ac.th/admissions/thai/bprograms/' };
})();
