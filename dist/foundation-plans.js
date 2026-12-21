(() => {
  // Study plans and selectable credit blocks transcribed from the faculty documents linked below.
  // A term key is zero-based, with three slots per academic year (first, second, summer).
  const names = {
    '5500111': 'Experiential English I', '5500112': 'Experiential English II',
    '2301107': 'Calculus I', '2301108': 'Calculus II', '2301207': 'Calculus III',
    '2304103': 'General Physics I', '2304104': 'General Physics II',
    '2304183': 'General Physics Laboratory I', '2304184': 'General Physics Laboratory II',
    '2201111': 'The Use of the Thai Language', '2202111': 'English I', '2202112': 'English II',
    '2202124': 'Introduction to English Translation', '2207143': 'Reasoning',
    '2303103': 'General Biology', '2303104': 'General Biology Laboratory', '3800101': 'General Psychology',
    '5602104': 'Entrepreneurial Math: From Business to AI', '5602105': 'Coding for Entrepreneurs: A Starter Guide',
    '5601104': 'Entrepreneurship Science', '5608331': 'Seminar in Integrated Innovation I',
    '5603103': 'Startup Essentials for Entrepreneurs', '5602106': 'Data-Driven Entrepreneurship: Probability, Statistic and Analytics',
    '5602107': 'Data Ecosystems and Algorithmic Thinking', '5601105': 'Essentials of Accounting and Finance',
    '5536121': 'English Technical Writing for Innovators', '5603104': 'Project Seed',
    '2952101': 'Principles of Economics', '2952165': 'Introduction to Computer Application for Economists',
    '2952351': 'Mathematics for Economists I', '2952352': 'Mathematics for Economists II',
    '2952301': 'Microeconomic Theory I', '2952302': 'Macroeconomic Theory I',
    '5509111': 'Essential English for Economics I', '5509122': 'Essential English for Economics II',
    '2601120': 'Financial Accounting', '2952319': 'ASEAN Economies',
    '2952496': 'Research Methodology', '2952498': 'Senior Research',
    '2800102': 'Foundations of Social Science for Communication', '2800125': 'Media and Communication Management Studies',
    '2800150': 'Writing for Media', '2800128': 'Art Appreciation for Media and Communication',
    '2800209': 'Law and Ethics for Communication Professionals', '2800151': 'Public Speaking and Presentation Skills',
    '2800120': 'Aesthetics in Media', '2800121': 'Principles and Practices of Human Communication',
    '2800230': 'Communication Studies and Contemporary Issues', '2800231': 'Fundamentals of Media Production',
    '2800232': 'Creative Writing for Media', '2800233': 'New Media Technology and Digital Society',
  };

  function plan(source, terms, selections = {}, intake = 0) {
    const rows = Object.entries(terms).flatMap(([term, text]) => text.trim().split(/\s+/).filter(Boolean).map(item => {
      const [code, credits] = item.split('/');
      return { term: Number(term), code, credits: Number(credits || 3), name: names[code], group: code.startsWith('55') ? 'language' : 'required' };
    }));
    return { source, rows, selections, ...(intake ? { intake } : {}) };
  }

  const plans = {};
  const use = (revisions, value) => revisions.forEach(id => { plans[id] = value; });

  // The Thai Communication Arts curriculum publishes a shared foundation followed by branch-specific courses.
  const commArts = {
    0: '5500111 2800120 2800121 2800230 2800118',
    1: '5500112 2800231 2800232 2800233 2800119',
    3: '2800234 2800235 2800236',
  };
  const communicationChoices = {
    0: [['gened',3],['special',3]], 1: [['gened',3],['special',3]],
    3: [['language',3],['gened',3]], 4: [['language',3],['gened',3],['major',3],['free',3]],
    6: [['major',3],['free',3]], 7: [['major',3]], 9: [['major',6]], 10: [['major',6]],
  };
  use(['4052','4053','4054','4055','4056','4057','4058'], plan("https://www.commarts.chula.ac.th/old/upload/2025/03/AF67A3AF-7F9A-EA61-37BD-93976A9642B7/BCA-2566V68.pdf"+'#page=26',commArts,communicationChoices));

  use(['4553'], plan("https://www.iscm.commarts.chula.ac.th/_docs/bcm-curriculum-2023.pdf"+'#page=9', {
    0:'2800102 2800125 2800150', 1:'2800128 2800209 2800151',
    3:'2800105 2800206 2800208 2800250 2800251', 4:'2800126 2800127 2800252',
    6:'2800378 2800379', 7:'2800207 2800383', 9:'2800382 2800420', 10:'2800384 2800421'
  }, { 0:[['gened',9]],1:[['gened',9]],3:[['gened',3]],4:[['gened',3],['major',6]],6:[['gened',3],['major',6],['free',3]],7:[['gened',3],['major',6],['free',3]],9:[['major',9]] }));

  use(['4925'], plan("https://www.psy.chula.ac.th/th/undergraduate/thai-program/structure", {
    0:'0123101 2207103 2303103 2303104/1 3800101 3800110/1 3804103 5500111',
    1:'3800111/4 3800121 3801110 3800200 5500112',
    3:'3800218/4 3801201 3803201 5500271', 4:'3800219/4 3802202 3805201 3806201 3808201 5500272',
    6:'3800315/4 3800230', 7:'3800120/1 3800316', 9:'3800411 3800422', 10:'3800412',
  }, { 1:[['gened',3]],3:[['gened',6]],6:[['major',9]],7:[['major',9],['gened',3]],9:[['major',6],['free',3]],10:[['major',6],['free',3]] }));

  const politicsFirstYear = {
    0:'2400111 2400113 2400118 2900111 5500111',
    1:'2400105 2400116 2900112 5500112',
  };
  const politicsChoices = { 0:[['gened',3]],1:[['gened',3]],6:[['major',3]],7:[['major',3]],9:[['major',6],['free',3]],10:[['major',6],['free',3]] };
  const politicsSecondYear = { 3:'2400112 2400114 2400119 5500223',4:'2400115 2400117 5500224' };
  use(['4048'], plan("https://www.polsci.chula.ac.th/uploads/menu-17/files-022058.pdf"+'#page=41', {
    ...politicsFirstYear, ...politicsSecondYear,
    3:politicsSecondYear[3]+' 2401217 2401300',4:politicsSecondYear[4]+' 2400206',
    6:'2401216 2401303 2401306',7:'2401301 2401304 2401305 2401309',9:'2401307 2401212',
  },politicsChoices));
  use(['4049'], plan("https://www.polsci.chula.ac.th/uploads/menu-17/files-022058.pdf"+'#page=44', {
    ...politicsFirstYear, ...politicsSecondYear,
    4:politicsSecondYear[4]+' 2402222', 6:'2402305 2402224 2402315 2402401',7:'2402310 2402402 2402223 2402309',
    9:'2402403 2402316',10:'2402300',
  },politicsChoices));
  use(['4050','4051'], plan("https://www.polsci.chula.ac.th/uploads/menu-17/files-022058.pdf"+'#page=46', {...politicsFirstYear,...politicsSecondYear}, {0:[['gened',3]],1:[['gened',3]]}));

  const artsShared = { 0:'2201111 2202111 2207143', 1:'2202112 2202124' };
  const artsChoices = {
    0:[['required',6,'วิชาพื้นฐานอักษรศาสตร์'],['major',3,'วิชาเอกหรือโท']],
    1:[['required',9,'วิชาพื้นฐานอักษรศาสตร์'],['major',0,'วิชาเอกหรือโท · 3–6 หน่วยกิต']],
    3:[['language',3],['required',6,'วิชาพื้นฐานอักษรศาสตร์'],['gened',3],['major',0,'วิชาเอกหรือโท · 6–9 หน่วยกิต']],
    4:[['required',6,'วิชาพื้นฐานอักษรศาสตร์'],['gened',6],['major',0,'วิชาเอกหรือโท · 6–9 หน่วยกิต']],
    6:[['major',0,'วิชาเอกหรือโท · 12–15 หน่วยกิต'],['free',3]],
    7:[['major',0,'วิชาเอกหรือโท · 12–15 หน่วยกิต'],['free',3]],
    9:[['major',0,'วิชาเอกหรือโท · 12–18 หน่วยกิต']],
    10:[['major',0,'วิชาเอกหรือโท · 12–18 หน่วยกิต']],
  };
  use(['4805','4807','4809','4810','4811','4812','4813','4814','4815','4817','4818','4820','4821','4823','4824','4825','4826','4828','4829','4831','4833','4834','4836','4839','4840','4841','4842','4843','4859'],plan("https://www.arts.chula.ac.th/th/ba-education/",artsShared,artsChoices));
  use(['4804'],plan("https://www.arts.chula.ac.th/th/wp-content/uploads/2023/06/%E0%B8%A1%E0%B8%84%E0%B8%AD.2_BALAC_2566.pdf"+'#page=16', {
    0:'2200100 2200102 2202118 2202125 2207143',1:'2200101 2202119 2202126',
    3:'2200215 2200214 2204211 2209221',4:'2206248 2200210',
  }, {
    0:[['language',3]],1:[['required',6,'เลือก 2 จาก 2200150, 2200333, 2207102'],['language',3]],
    3:[['major',3]],4:[['required',3,'เลือก 2202203 หรือ 2200334'],['major',3,'วิชาวัฒนธรรมศึกษา'],['major',3]],
    6:[['major',9,'วิชาวัฒนธรรมศึกษา'],['major',3],['gened',3]],7:[['major',9,'วิชาวัฒนธรรมศึกษา'],['major',3],['gened',3]],
    9:[['major',6,'วิชาวัฒนธรรมศึกษา'],['major',6],['free',3],['gened',3]],
  }));

  use(['4088'],plan("https://www.eba.econ.chula.ac.th/wp-content/uploads/2025/08/GB25.pdf#page=12",{
    0:'2952101/4 2952165 2952351/4 5509111',1:'2952301/4 2952302/4 2952352/4 5509122',2:'2601120 2952319',
    3:'2952353/4 5509213',4:'2952321 2952315 2952355 5509224',5:'2952322',
    6:'5509315',9:'2952496/2',10:'2952498/4',
  }, {
    0:[['gened',3]],1:[['gened',3]],3:[['major',0,'ตรวจกลุ่มเรียนสำหรับ Microeconomics II, Macroeconomics II และวิชาแกนเศรษฐศาสตร์'],['gened',3]],
    4:[['major',0,'ตรวจกลุ่มเรียนสำหรับวิชาแกนเศรษฐศาสตร์']],6:[['major',0,'เลือกวิชาตามกลุ่มแผน']],7:[['major',3]],
  },2568));

  use(['4884'],plan("https://csii.chula.ac.th/wp-content/uploads/2024/09/Revised-Curriculum-2024.pdf#page=7", {
    0:'5602104 5602105 5601104 5608331/1 5603103/2',1:'5602106 5602107 5601105 5536121 5603104/2',
    3:'5602203 5601203 5601204 5603203/2',4:'5602204 5601205 5601206 5603204/2',
    6:'5603303/2',7:'5603304/2',9:'5603403/4',10:'5603404/4',
  },{0:[['major',6,'Transdisciplinary Study']],1:[['major',6,'Transdisciplinary Study']],3:[['major',6,'Specialization']],4:[['major',6,'Specialization']],6:[['major',6,'Specialization']],7:[['major',0,'เลือกรายวิชาตามแผน Semester Abroad']],9:[['major',3,'Specialization']],10:[['major',3,'Specialization']]}));

  // Group I and II swap several first-year courses. Only list the common same-term subjects here.
  const engineeringCommon = { 0:'2301107 2304103 2304183/1 5500111',1:'2301108 2304104 2304184/1 5500112' };
  const engineeringChoices = {0:[['required',0,'เพิ่มวิชาตาม Group I หรือ Group II ในคู่มือคณะ']],1:[['required',0,'เพิ่มวิชาตาม Group I หรือ Group II ในคู่มือคณะ']]};
  use(['4776','4779','4780','4785','4786','4787','4850','4068'],plan("https://ee.eng.chula.ac.th/wp-content/uploads/2025/09/Bulletin-2025.pdf#page=11",engineeringCommon,engineeringChoices,2568));
  use(['4789'],plan("https://ee.eng.chula.ac.th/wp-content/uploads/2025/09/Bulletin-2025.pdf#page=11",{
    ...engineeringCommon,
    3:'2100201 2101252 2103213 2112342 2301207 5500208',
    4:'2100202 2101202 2101253 2101254/2 2108298 2112347/2',
    6:'2101313 2101315 2101321 2101322/1 2101337 2112344/1 5500308',
    7:'2101314 2101338 2101421 2112440 2108306/1 2100223',8:'2100301/2',
    9:'2101408 2101456',10:'2101454 2101491',
  },{...engineeringChoices,4:[['gened',3]],7:[['major',3]],9:[['major',3],['free',3]],10:[['required',3,'เลือก 2101499 หรือ 2100499']]},2568));


  const medicalSource = 'https://acad.md.chula.ac.th/wp-content/uploads/2025/01/2567-MDCU-curriculum.pdf#page=24';
  const dentalSource = "https://www.dent.chula.ac.th/wp-content/uploads/2024/02/%E0%B9%80%E0%B8%A5%E0%B9%88%E0%B8%A1%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81%E0%B8%AA%E0%B8%B9%E0%B8%95%E0%B8%A3-%E0%B8%97%E0%B8%9A-%E0%B8%9B%E0%B8%A3%E0%B8%B1%E0%B8%9A%E0%B8%9B%E0%B8%A3%E0%B8%B8%E0%B8%87-2566-%E0%B8%99%E0%B8%B4%E0%B8%AA%E0%B8%B4%E0%B8%95.pdf";
  const clinical = ['required',0,'เลือกกลุ่มฝึกปฏิบัติตามแผนคลินิกที่คณะจัด'];
  const medicalNames = {
  "3050101": "Introduction to Medical Profession",
  "3050102": "Medical Professional Development I",
  "3050103": "Medical Professional Development II",
  "3050108": "Cell Biology and Medical Biochemistry",
  "3050110": "Integumentary and Musculoskeletal Systems I",
  "3050112": "Nervous System I",
  "3050114": "Respiratory System I",
  "3050116": "Cardiovascular System I",
  "3050118": "Gastrointestinal System I",
  "3050120": "Urinary System I",
  "3050122": "Reproductive System I",
  "3050124": "Endocrine System I",
  "3050126": "Nervous System II",
  "3050202": "Medical Professional Development III",
  "3050203": "Medical Professional Development IV",
  "3050206": "Human Life",
  "3050208": "Epidemiology, Research Methodology and Biostatistics",
  "3050210": "Medical Genetics and Principle of Embryology",
  "3050212": "Principle of Immunology",
  "3050214": "Principle of Medical Microbiology and Parasitology",
  "3050216": "Principle of Pathology",
  "3050218": "Principle of Pharmacology",
  "3050220": "Endocrine System II",
  "3050222": "Clinical Hematology",
  "3050224": "Cardiovascular System II",
  "3050226": "Respiratory System II",
  "3050228": "Urinary System II",
  "3050302": "Medical Professional Development V",
  "3050303": "Medical Professional Development VI",
  "3050306": "Medical Ethics and Law I",
  "3050308": "Gastrointestinal System II",
  "3050310": "Integumentary System II",
  "3050312": "Musculoskeletal System II",
  "3050314": "Reproductive System II",
  "3050316": "Nervous System III",
  "3050318": "Clinical Immunology and Infectious Diseases",
  "3050326": "Psychopathology",
  "3050338": "Foundation of Clinical Competency",
  "3050346": "Diagnostic Radiology I",
  "3050348": "Nuclear Medicine, Therapeutic Radiology and Oncology",
  "5500131": "English for Medical Students I",
  "5500132": "English for Medical Students II",
  "5500231": "English for Medical Students III",
  "5500232": "English for Medical Students IV",
  "5500332": "English for Medical Students V"
};
  const medicine = plan(medicalSource, {
  "0": "3050101/2 3050102/1 3050108/3 3050110/3 3050112/2 3050114/2 3050116/2 5500131/3",
  "1": "3050103/1 3050118/2 3050120/2 3050122/2 3050124/2 3050126/3 5500132/1",
  "3": "3050202/1 3050206/1 3050208/2 3050210/1 3050212/2 3050214/2 3050216/2 3050218/2 3050220/2 5500231/3",
  "4": "3050203/1 3050222/2 3050224/2 3050226/2 3050228/2 5500232/2",
  "6": "3050302/1 3050308/2 3050310/2 3050312/1 3050314/2 3050316/2 3050318/2 3050326/1",
  "7": "3050303/1 3050306/1 3050338/3 3050346/2 3050348/1 5500332/1"
}, {
    0:[['gened',3]],3:[['gened',6],['major',2,'เลือกรายวิชาของแผน ก ข หรือ ค']],4:[['major',2,'เลือกรายวิชาของแผน ก ข หรือ ค']],
    6:[['free',6]],7:[['gened',3],['major',0,'เลือกรายวิชาของแผน ก ข หรือ ค']],
    9:[clinical],10:[clinical],12:[clinical],13:[clinical],15:[clinical],16:[clinical],
  });
  medicine.rows.forEach(row => { row.name = medicalNames[row.code]; });
  use(['4885'],medicine);

  use(['4059'],plan(dentalSource+'#page=18', {
    0:'3200104/2 3200111/1 3200115/1 3213114/2 3216101/1 3216102/1 5500111',
    1:'3200112/1 3200113/2 3200114/1 3200116/1 3205101/2 3213113/1 3214101/1 3214103/1 5500112',
    3:'3200204/1 3200210/2 3200213 3201222/2 3201223/2 3201225/1 3202204/2 3202205/1 3207245/1 3207248/1 5500212',
    4:'3200207 3200208/1 3200209 3200229/1 3202206/1 3203201/2 3203202/1 3204202/1 3207201/1 3207202/1 3208201/1 3209201/1 3209202/1',
    6:'3200303/1 3200305 3200310/2 3200312/1 3200318/1 3200319/2 3200321/2 3200339/1 3207308/1 3207309/1 3208301/1 3208302/1 3210304/1 3214307/1 3215311/1 3216303/1',
    7:'3200307 3200322/2 3200349/1 3200352/1 3207316/1 3207317/1 3207326/1 3207327/1 3208303/1 3208304/1 3208305/1 3214305/1 3214306/2 3215312/1 3215321/1 3216304/1',
    8:'3200314/2 3200315/1 5500213',
    9:'3200405/1 3200408/1 3206405/1 3206406/1 3207420/1 3207421/1 3207425/1 3207427/1 3208401/1 3208404/1 3212404/1 3215411/1',
    10:'3206407/1 3206408/1 3210409/1 3212405/1 3212406/1 3214404/2 3215412/1 3216405/2 3216406/1',
    12:'3207531 3210508/1 3211502/1 3214503/2 3200551/1',13:'3200505/1 3200511/2 3200518/1 3206501/1 3208502/1',
    15:'3200606/1 3200607/2 3204604/1 3210610/1',16:'3200610/1',
  }, {
    0:[['gened',0,'GenEd · 3–6 หน่วยกิต'],['special',3]],1:[['gened',0,'GenEd · 3–6 หน่วยกิต'],['special',3]],
    3:[['required',0,'ตรวจรายวิชาตลอดปีจากผังทางการ']],6:[['required',0,'ตรวจรายวิชาตลอดปีจากผังทางการ']],
    9:[clinical],10:[clinical],12:[clinical],13:[clinical],15:[clinical],16:[clinical],
  }));

  use(["4061"], plan("https://www.ahs.chula.ac.th/wp-content/uploads/2026/06/%E0%B8%84%E0%B8%B9%E0%B9%88%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%A5%E0%B8%87%E0%B8%97%E0%B8%B0%E0%B9%80%E0%B8%9A%E0%B8%B5%E0%B8%A2%E0%B8%99%E0%B9%80%E0%B8%A3%E0%B8%B5%E0%B8%A2%E0%B8%99%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81%E0%B8%AA%E0%B8%B9%E0%B8%95%E0%B8%A3-%E0%B8%A7%E0%B8%97.%E0%B8%9A.-%E0%B8%AA%E0%B8%B2%E0%B8%82%E0%B8%B2%E0%B8%A7%E0%B8%B4%E0%B8%8A%E0%B8%B2%E0%B8%81%E0%B8%B2%E0%B8%A2%E0%B8%A0%E0%B8%B2%E0%B8%9E%E0%B8%9A%E0%B8%B3%E0%B8%9A%E0%B8%B1%E0%B8%94-%E0%B8%9B%E0%B8%B5%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B8%A8%E0%B8%B6%E0%B8%81%E0%B8%A9%E0%B8%B2-2569.pdf#page=15", {
    0: "2302161 2302178/1 2304111/2 2304189/1 3742114 5500111",
    1: "2301103 2303103 2303104/1 2304112/2 3742115/2 3742116 3742204/1 3804102/2 5500112",
    3: "3002361/1 3742224/4 3742231/2 3742232/2 3742233/2 3800102",
    4: "2310222/2 3742219/2 3742220/2 3742228/2 3742234/2 3742235/2 3742304/1 5500211",
    6: "3742236/2 3742375/1 3742359 3742361 3742363 3742365 3742367/2 3742372/2 5500311",
    7: "3742326/1 3742360/2 3742362/2 3742364/2 3742366/2 3742370/2 3742373/2 3742374/1 2800121",
    8: "3742444",
    9: "3742443/2 3742445 3742450/1 3742451/1 3742453/1",
    10: "3742446 3742447"
  }, {"0":[["gened",6]],"3":[["gened",3],["free",3]],"9":[["required",0,"ตรวจวิชาตลอดปีและกลุ่มฝึกงาน"]],"10":[["required",0,"ตรวจวิชาตลอดปีและกลุ่มฝึกงาน"]]}, 2569));

  use(["4097"], plan("https://www.ahs.chula.ac.th/wp-content/uploads/2026/06/%E0%B8%84%E0%B8%B9%E0%B9%88%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%A5%E0%B8%87%E0%B8%97%E0%B8%B0%E0%B9%80%E0%B8%9A%E0%B8%B5%E0%B8%A2%E0%B8%99%E0%B9%80%E0%B8%A3%E0%B8%B5%E0%B8%A2%E0%B8%99%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81%E0%B8%AA%E0%B8%B9%E0%B8%95%E0%B8%A3-%E0%B8%A7%E0%B8%97.%E0%B8%9A.-%E0%B8%AA%E0%B8%B2%E0%B8%82%E0%B8%B2%E0%B8%A7%E0%B8%B4%E0%B8%8A%E0%B8%B2%E0%B9%80%E0%B8%97%E0%B8%84%E0%B8%99%E0%B8%B4%E0%B8%84%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B9%81%E0%B8%9E%E0%B8%97%E0%B8%A2%E0%B9%8C.pdf#page=17", {
    0: "2302161 2302178/1 2304110/2 2304189/1 5500111 3741107/1 3741108/1",
    1: "2301103 2302170 2302219/1 2303103 2303104/1 5500112 3741104/2 3741105/1 3741106/1",
    3: "3741201/1 3741202/1 3741219/1 3741206/1 3741208/2 3741211/2 3741212/1",
    4: "2603282 3001221/2 3001222/1 3009201/2 3017311/2 3741301/1 3741302/1 5500211"
  }, {"0":[["gened",6],["free",3]],"1":[["gened",3],["free",1]],"3":[["major",3,"เลือกกลุ่มวิชาเฉพาะทาง"],["free",2]],"4":[["gened",3]]}, 2569));

  use(["4064"], plan("https://www.ahs.chula.ac.th/wp-content/uploads/2026/06/%E0%B8%84%E0%B8%B9%E0%B9%88%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%A5%E0%B8%87%E0%B8%97%E0%B8%B0%E0%B9%80%E0%B8%9A%E0%B8%B5%E0%B8%A2%E0%B8%99%E0%B9%80%E0%B8%A3%E0%B8%B5%E0%B8%A2%E0%B8%99%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81%E0%B8%AA%E0%B8%B9%E0%B8%95%E0%B8%A3-%E0%B8%A7%E0%B8%97.%E0%B8%9A.-%E0%B8%AA%E0%B8%B2%E0%B8%8A%E0%B8%B2%E0%B8%A7%E0%B8%B4%E0%B8%8A%E0%B8%B2%E0%B9%82%E0%B8%A0%E0%B8%8A%E0%B8%99%E0%B8%B2%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B9%81%E0%B8%A5%E0%B8%B0%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B8%81%E0%B8%B3%E0%B8%AB%E0%B8%99%E0%B8%94%E0%B8%AD%E0%B8%B2%E0%B8%AB%E0%B8%B2%E0%B8%A3.pdf#page=42", {
    0: "2302161 2302178/1 2304111/2 2304189/1 3743100/1 5500111",
    1: "2303103 2303104/1 2304112/2 2302170 2302219/1 3001221/2 3001222/1 3017311/2 5500112",
    3: "3741303/2 3743201 3743202 3743203/2 3743207",
    4: "2301103 2310222/2 2310252/1 2603282 3009201/2 3743301 3743309/1 3743310/1 5500211"
  }, {"0":[["gened",6]],"1":[["gened",3]],"3":[["free",3],["gened",6]],"4":[["special",3]]}, 2569));

  use(["4924"], plan("https://www.ahs.chula.ac.th/wp-content/uploads/2026/06/%E0%B8%84%E0%B8%B9%E0%B9%88%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%A5%E0%B8%87%E0%B8%97%E0%B8%B0%E0%B9%80%E0%B8%9A%E0%B8%B5%E0%B8%A2%E0%B8%99%E0%B8%A3%E0%B8%B5%E0%B8%A2%E0%B8%99%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81%E0%B8%AA%E0%B8%B9%E0%B8%95%E0%B8%A3-%E0%B8%A7%E0%B8%97.%E0%B8%9A.-%E0%B8%AA%E0%B8%B2%E0%B8%82%E0%B8%B2%E0%B8%A7%E0%B8%B4%E0%B8%8A%E0%B8%B2%E0%B8%A3%E0%B8%B1%E0%B8%87%E0%B8%AA%E0%B8%B5%E0%B9%80%E0%B8%97%E0%B8%84%E0%B8%99%E0%B8%B4%E0%B8%84.pdf#page=10", {
    0: "2302161 2302178/1 2304111/2 2304189/1 2301107 3706102/2 5500111",
    1: "2303103 2303104/1 2304112/2 2302170 2301108 3011101/1 5500112",
    3: "3011202/2 3011203/1 3011204/2 3706201/2 3706202/2 3706204 3706205/2 3706206/2",
    4: "2310222/2 2310252/1 2603282 3001221/2 3001222/1 3009201/2 3017311/2 5500211",
    6: "3011303/1 3011309/2 3011310/2 3011311/2 3706304/1 3706305/2 3706306 3706307/2 5500311",
    7: "3011312/2 3011313/2 3011314 3011315/2 3706303/1 3706326 3706371/2",
    9: "3011402/2 3011403/2 3011404/2 3011405 3011441/2 3706401/1 3706472/1",
    10: "3011406 3011407 3706473/1"
  }, {"0":[["gened",3],["free",3]],"1":[["gened",3],["free",3]],"3":[["gened",3]]}, 2569));

  window.ChulaFoundationPlans = plans;
})();
