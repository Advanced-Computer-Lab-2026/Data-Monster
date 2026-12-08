const password = 'password123';

const blockingStepByWorkflowStatus = {
  'Not Started': 'Submit scheduling preferences',
  Draft: 'Complete course selection',
  'Ready for Student Review': 'Student review pending',
  'Change Request Pending': 'Advisor or Coordinator response pending',
  'Pending Approval': 'Coordinator approval pending',
  'Awaiting Payment Choice': 'Choose payment method',
  'Ready to Process': 'Process completed schedule',
  'Swap Request Open': 'Awaiting an eligible swap completion'
};

const staff = (fullName, email, role, extra = {}) => ({ fullName, email, password, role, isActive: true, ...extra });

const student = (fullName, email, studentId, studentType, major, currentSemester, studyGroup, gpa, academicStanding, workflowStatus, assignedAdvisorEmail, isActive = true, extra = {}) => ({
  fullName,
  email,
  password,
  role: studentType === 'advising' ? 'advisingStudent' : 'normalStudent',
  isActive,
  studentId,
  studentType,
  faculty: 'MET',
  major,
  currentSemester,
  studyGroup,
  gpa,
  academicStanding,
  workflowStatus,
  scheduleStatus: workflowStatus,
  ...(studentType === 'advising' ? { advisingReason: workflowStatus === 'Change Request Pending' ? 'Schedule change request' : 'Semester advising' } : {}),
  ...(workflowStatus === 'Change Request Pending' ? { pendingRequestType: 'Schedule change' } : workflowStatus === 'Pending Approval' ? { pendingRequestType: 'Course approval' } : {}),
  ...(blockingStepByWorkflowStatus[workflowStatus] ? { blockingStep: blockingStepByWorkflowStatus[workflowStatus] } : {}),
  ...(assignedAdvisorEmail ? { assignedAdvisorEmail } : {}),
  ...extra
});

module.exports = [
  staff('Dr. Salma Hassan', 'salma.hassan@guc.edu.eg', 'advisor'),
  staff('Dr. Ahmed Fathy', 'dr.ahmed.fathy@guc.edu.eg', 'advisor'),
  staff('Yosef Abdelrahman', 'yosef.abdelrahman@student.guc.edu.eg', 'advisor'),
  staff('Mostafa Elibrashi', 'mostafa.elibrashi@student.guc.edu.eg', 'advisor'),
  staff('Dr. Khaled Amin', 'dr.khaled.amin@guc.edu.eg', 'advisor'),
  staff('Dr. Rana Youssef', 'dr.rana.youssef@guc.edu.eg', 'advisor'),
  staff('Dr. Omar El Ibrashi', 'dr.omar.elibrashi@guc.edu.eg', 'advisor'),
  staff('Dr. Dina Saber', 'dr.dina.saber@guc.edu.eg', 'advisor'),
  staff('Dr. Hany Naguib', 'dr.hany.naguib@guc.edu.eg', 'advisor', { inAdvisingSystem: false }),
  staff('Dr. Mona Lotfy', 'dr.mona.lotfy@guc.edu.eg', 'advisor', { isActive: false }),

  staff('Nour El Masry', 'nour.elmasry@guc.edu.eg', 'coordinator'),
  staff('Yara Mahmoud', 'yara.mahmoud@guc.edu.eg', 'coordinator'),
  staff('Mostafa Ahmed', 'mostafa.ahmed@guc.edu.eg', 'coordinator', { isActive: false }),


  staff('Omar Farouk', 'omar.farouk@guc.edu.eg', 'administrator'),
  staff('Maha Hassan', 'maha.hassan.admin@guc.edu.eg', 'administrator'),
  staff('Essam Ghaleb', 'essam.ghaleb@student.guc.edu.eg', 'administrator'),
  staff('Hassan Mohamed', 'hassan.mohamed@guc.edu.eg', 'administrator', { isActive: false }),

  staff('Mohamed Elsegeeny', 'mohamed.elsegeeny@student.guc.edu.eg', 'coordinator'),
  student('Mark Ket', 'mark.ket@student.guc.edu.eg', '61-2407', 'advising', 'CS', 5, '5th Semester - Group 1', 3.10, 'Good Academic Standing', 'Ready for Student Review', 'salma.hassan@guc.edu.eg'),
  student('Omar Fakhry', 'omar.fakhry@student.guc.edu.eg', '61-2408', 'normal', 'CS', 5, '5th Semester - Group 1', 3.10, 'Good Academic Standing', 'Schedule Assigned'),

  student('Mariam Adel Hassan', 'mariam.adel@student.guc.edu.eg', '61-2101', 'advising', 'CS', 5, '5th Semester - Group 1', 2.74, 'Good Academic Standing', 'Not Started', 'salma.hassan@guc.edu.eg'),
  student('Zeyad Abdelhamid', 'zeyad.abdelhamid@student.guc.edu.eg', '61-2412', 'advising', 'CS', 5, '5th Semester - Group 1', 3.10, 'Good Academic Standing', 'Ready for Student Review', 'salma.hassan@guc.edu.eg', true, { transcript: [
    { courseCode: 'CSEN 102', grade: '3.3', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'MATH 103', grade: '3.0', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'PHYS 101', grade: '2.7', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'CSEN 202', grade: '3.3', semesterTaken: 2, academicYear: '2023/2024', season: 'Spring', attempt: 'regular', status: 'completed' },
    { courseCode: 'MATH 203', grade: '3.0', semesterTaken: 2, academicYear: '2023/2024', season: 'Spring', attempt: 'regular', status: 'completed' },
    { courseCode: 'PHYS 202', grade: '2.7', semesterTaken: 2, academicYear: '2023/2024', season: 'Spring', attempt: 'regular', status: 'completed' },
    { courseCode: 'ENGD 301', grade: '3.0', semesterTaken: 3, academicYear: '2024/2025', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'ELCT 201', grade: '3.3', semesterTaken: 3, academicYear: '2024/2025', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'CSEN 301', grade: '3.0', semesterTaken: 4, academicYear: '2024/2025', season: 'Spring', attempt: 'regular', status: 'completed' },
    { courseCode: 'MATH 301', grade: '2.7', semesterTaken: 4, academicYear: '2024/2025', season: 'Spring', attempt: 'regular', status: 'completed' }
  ] }),
  student('Mina Hassan Farid', 'mina.hassan.demo@student.guc.edu.eg', '61-2411', 'advising', 'CS', 5, '5th Semester - Group 1', 2.93, 'Good Academic Standing', 'Ready for Student Review', 'salma.hassan@guc.edu.eg', true, { transcript: [
    { courseCode: 'CSEN 102', grade: '3.3', semesterTaken: 1, academicYear: '2024/2025', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'MATH 103', grade: '3.0', semesterTaken: 1, academicYear: '2024/2025', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'PHYS 101', grade: '2.7', semesterTaken: 1, academicYear: '2024/2025', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'CSEN 202', grade: '3.3', semesterTaken: 2, academicYear: '2024/2025', season: 'Spring', attempt: 'regular', status: 'completed' },
    { courseCode: 'MATH 203', grade: '3.0', semesterTaken: 2, academicYear: '2024/2025', season: 'Spring', attempt: 'regular', status: 'completed' },
    { courseCode: 'PHYS 202', grade: '2.7', semesterTaken: 2, academicYear: '2024/2025', season: 'Spring', attempt: 'regular', status: 'completed' },
    { courseCode: 'ENGD 301', grade: '3.0', semesterTaken: 3, academicYear: '2025/2026', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'ELCT 201', grade: '3.3', semesterTaken: 3, academicYear: '2025/2026', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'CSEN 301', grade: '3.0', semesterTaken: 3, academicYear: '2025/2026', season: 'Winter', attempt: 'regular', status: 'completed' },
    { courseCode: 'MATH 301', grade: '2.7', semesterTaken: 4, academicYear: '2025/2026', season: 'Spring', attempt: 'regular', status: 'completed' }
  ] }),
  student('Youssef Tarek Nabil', 'youssef.tarek@student.guc.edu.eg', '61-2102', 'advising', 'CS', 5, '5th Semester - Group 2', 1.88, 'Probation', 'Draft', 'salma.hassan@guc.edu.eg'),
  student('Jana Samir Fawzy', 'jana.samir@student.guc.edu.eg', '61-2103', 'advising', 'DMET', 5, '5th Semester - Group 1', 3.12, 'Good Academic Standing', 'Ready for Student Review', 'dr.rana.youssef@guc.edu.eg'),
  student('Karim Hany Adel', 'karim.hany@student.guc.edu.eg', '61-2104', 'advising', 'CS', 7, '7th Semester - Group 1', 2.56, 'Good Academic Standing', 'Pending Approval', 'dr.ahmed.fathy@guc.edu.eg'),
  student('Laila Mostafa Eid', 'laila.mostafa@student.guc.edu.eg', '61-2105', 'advising', 'DMET', 5, '5th Semester - Group 2', 1.94, 'Probation', 'Awaiting Payment Choice', 'dr.dina.saber@guc.edu.eg'),
  student('Adham Sherif Ali', 'adham.sherif@student.guc.edu.eg', '61-2106', 'advising', 'CS', 7, '7th Semester - Group 1', 2.91, 'Good Academic Standing', 'Ready to Process', 'salma.hassan@guc.edu.eg'),
  student('Sara Wael Nassar', 'sara.wael@student.guc.edu.eg', '61-2107', 'advising', 'DMET', 7, '7th Semester - Group 2', 3.35, 'Good Academic Standing', 'Processed', 'dr.khaled.amin@guc.edu.eg'),
  student('Ziad Emad Saleh', 'ziad.emad@student.guc.edu.eg', '61-2108', 'advising', 'CS', 9, '9th Semester - Group 1', 2.63, 'Good Academic Standing', 'Change Request Pending', 'dr.rana.youssef@guc.edu.eg'),
  student('Nada Amr Saad', 'nada.amr@student.guc.edu.eg', '61-2109', 'advising', 'DMET', 9, '9th Semester - Group 1', 3.06, 'Good Academic Standing', 'Not Started', 'dr.ahmed.fathy@guc.edu.eg'),
  student('Mostafa Rami Yassin', 'mostafa.rami@student.guc.edu.eg', '61-2110', 'advising', 'CS', 9, '9th Semester - Group 2', 2.48, 'Good Academic Standing', 'Draft', 'dr.dina.saber@guc.edu.eg'),

  student('Omar Hany Mahmoud', 'omar.hany@student.guc.edu.eg', '61-2001', 'normal', 'CS', 5, '5th Semester - Group 1', 3.1, 'Good Academic Standing', 'Schedule Assigned'),
  student('Aly Elamragy', 'aly.elamragy@student.guc.edu.eg', '61-2410', 'normal', 'CS', 5, '5th Semester - Group 1', 3.1, 'Good Academic Standing', 'Schedule Assigned', undefined, true, { transcript: [
    { courseCode: 'CSEN 102', grade: '3.3', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', status: 'completed' },
    { courseCode: 'MATH 103', grade: '3.0', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', status: 'completed' },
    { courseCode: 'PHYS 101', grade: '2.7', semesterTaken: 1, academicYear: '2023/2024', season: 'Winter', status: 'completed' },
    { courseCode: 'CSEN 202', grade: '3.3', semesterTaken: 2, academicYear: '2023/2024', season: 'Spring', status: 'completed' },
    { courseCode: 'MATH 203', grade: '3.0', semesterTaken: 2, academicYear: '2023/2024', season: 'Spring', status: 'completed' },
    { courseCode: 'PHYS 202', grade: '2.7', semesterTaken: 2, academicYear: '2023/2024', season: 'Spring', status: 'completed' },
    { courseCode: 'ENGD 301', grade: '3.0', semesterTaken: 3, academicYear: '2024/2025', season: 'Winter', status: 'completed' },
    { courseCode: 'ELCT 201', grade: '3.3', semesterTaken: 3, academicYear: '2024/2025', season: 'Winter', status: 'completed' },
    { courseCode: 'CSEN 301', grade: '3.0', semesterTaken: 4, academicYear: '2024/2025', season: 'Spring', status: 'completed' },
    { courseCode: 'MATH 301', grade: '2.7', semesterTaken: 4, academicYear: '2024/2025', season: 'Spring', status: 'completed' },
    { courseCode: 'CSEN 401', grade: '3.3', semesterTaken: 4, academicYear: '2024/2025', season: 'Spring', status: 'completed' },
    { courseCode: 'CSEN 501', grade: '3.0', semesterTaken: 5, academicYear: '2025/2026', season: 'Winter', status: 'completed' },
    { courseCode: 'CSEN 502', grade: '3.7', semesterTaken: 5, academicYear: '2025/2026', season: 'Winter', status: 'completed' },
    { courseCode: 'MATH 501', grade: '2.7', semesterTaken: 5, academicYear: '2025/2026', season: 'Winter', status: 'completed' }
  ] }),
  student('Heba Fathy Saleh', 'heba.fathy@student.guc.edu.eg', '61-2002', 'normal', 'DMET', 5, '5th Semester - Group 2', 2.82, 'Good Academic Standing', 'Schedule Assigned'),
  student('Mazen Adel Mostafa', 'mazen.adel@student.guc.edu.eg', '61-2003', 'normal', 'CS', 5, '5th Semester - Group 2', 2.67, 'Good Academic Standing', 'Swap Request Open'),
  student('Nour Ahmed Samir', 'nour.ahmed@student.guc.edu.eg', '61-2004', 'normal', 'DMET', 5, '5th Semester - Group 2', 2.51, 'Good Academic Standing', 'Schedule Assigned', undefined, false),

  // Lifecycle and search/filter fixtures across every semester and both even/odd terms.
  student('Farah Tamer Nabil', 'farah.tamer@student.guc.edu.eg', '61-2301', 'advising', 'CS', 2, '2nd Semester - Group 1', 3.42, 'Good Academic Standing', 'Not Started', 'salma.hassan@guc.edu.eg'),
  student('Seif Ashraf Adel', 'seif.ashraf@student.guc.edu.eg', '61-2302', 'advising', 'DMET', 4, '4th Semester - Group 2', 1.72, 'Probation', 'Draft', 'dr.khaled.amin@guc.edu.eg'),
  student('Salma Hossam Eid', 'salma.hossam@student.guc.edu.eg', '61-2303', 'advising', 'DMET', 1, '1st Semester - Group 1', 3.56, 'Good Academic Standing', 'Not Started', 'dr.dina.saber@guc.edu.eg'),
  student('Fady Maher Zaki', 'fady.maher@student.guc.edu.eg', '61-2304', 'normal', 'CS', 3, '3rd Semester - Group 2', 2.35, 'Probation', 'Schedule Assigned'),
  student('Malak Wael Hany', 'malak.wael@student.guc.edu.eg', '61-2305', 'advising', 'CS', 6, '6th Semester - Group 1', 2.88, 'Good Academic Standing', 'Ready for Student Review', 'dr.rana.youssef@guc.edu.eg'),
  student('Ola Karim Samy', 'ola.karim@student.guc.edu.eg', '61-2306', 'advising', 'DMET', 8, '8th Semester - Group 1', 2.21, 'Probation', 'Pending Approval', 'dr.ahmed.fathy@guc.edu.eg'),
  student('Amr Fady Hassan', 'amr.fady@student.guc.edu.eg', '61-2307', 'advising', 'CS', 10, '10th Semester - Group 2', 3.67, 'Good Academic Standing', 'Awaiting Payment Choice', 'dr.dina.saber@guc.edu.eg'),
  student('Lina Sameh Omar', 'lina.sameh@student.guc.edu.eg', '61-2308', 'advising', 'DMET', 2, '2nd Semester - Group 2', 2.64, 'Good Academic Standing', 'Ready to Process', 'salma.hassan@guc.edu.eg'),
  student('Rana Tarek Adel', 'rana.tarek@student.guc.edu.eg', '61-2309', 'advising', 'DMET', 6, '6th Semester - Group 2', 1.96, 'Probation', 'Change Request Pending', 'dr.rana.youssef@guc.edu.eg'),
  student('Nadine Wael Fathy', 'nadine.wael@student.guc.edu.eg', '61-2310', 'advising', 'CS', 10, '10th Semester - Group 1', 3.21, 'Good Academic Standing', 'Deferred to Next Installment', 'dr.ahmed.fathy@guc.edu.eg', false),
  student('Kareem Hossam Nabil', 'kareem.hossam@student.guc.edu.eg', '61-2311', 'normal', 'CS', 4, '4th Semester - Group 1', 3.18, 'Good Academic Standing', 'Swap Completed'),
  student('Dina Sherif Maher', 'dina.sherif@student.guc.edu.eg', '61-2312', 'normal', 'DMET', 6, '6th Semester - Group 2', 2.43, 'Probation', 'Swap Withdrawn'),
  student('Tamer Wael Samir', 'tamer.wael@student.guc.edu.eg', '61-2313', 'normal', 'CS', 8, '8th Semester - Group 1', 2.96, 'Good Academic Standing', 'Swap Expired'),
  student('Hana Rami Youssef', 'hana.rami@student.guc.edu.eg', '61-2314', 'normal', 'DMET', 10, '10th Semester - Group 2', 3.81, 'Good Academic Standing', 'Schedule Assigned'),
  student('Youssef Amin Farid', 'youssef.amin@student.guc.edu.eg', '61-2315', 'advising', 'CS', 8, '8th Semester - Group 2', 2.77, 'Good Academic Standing', 'Reopened', undefined, true, { pendingRequestType: 'Schedule' }),
  // Dedicated fixture account; requirement evaluation students use IDs 61-2401 through 61-2404.
  student('Hassan Ahmed', 'hassan.ahmed@student.guc.edu.eg', '61-2405', 'advising', 'CS', 7, '7th Semester - Group 1', 3.2, 'Good Academic Standing', 'Draft', 'salma.hassan@guc.edu.eg'),
  student('Hassan Fathy Saleh', 'hassan.fathy@student.guc.edu.eg', '61-2406', 'advising', 'CS', 5, '5th Semester - Group 1', 2.8, 'Good Academic Standing', 'Ready for Student Review', 'salma.hassan@guc.edu.eg'),

  // Normal-looking advising students for bachelor-project and credit-limit evaluation cases.
  student('Farida Hassan Mostafa', 'farida.hassan@student.guc.edu.eg', '61-2401', 'advising', 'CS', 8, '8th Semester - Group 1', 2.86, 'Good Academic Standing', 'Not Started', 'salma.hassan@guc.edu.eg'),
  student('Yassin Omar Samy', 'yassin.omar@student.guc.edu.eg', '61-2402', 'advising', 'CS', 5, '5th Semester - Group 1', 2.91, 'Good Academic Standing', 'Not Started', 'salma.hassan@guc.edu.eg'),
  student('Lina Tarek Adel', 'lina.tarek@student.guc.edu.eg', '61-2403', 'advising', 'CS', 8, '8th Semester - Group 2', 2.35, 'Good Academic Standing', 'Not Started', 'salma.hassan@guc.edu.eg'),
  student('Hassan Sherif Nabil', 'hassan.sherif@student.guc.edu.eg', '61-2404', 'advising', 'CS', 5, '5th Semester - Group 2', 2.64, 'Good Academic Standing', 'Not Started', 'salma.hassan@guc.edu.eg'),
  student('Nadine Hossam Khalil', 'nadine.hossam@student.guc.edu.eg', '61-2407', 'advising', 'CS', 9, '9th Semester - Group 1', 2.91, 'Good Academic Standing', 'Not Started', 'salma.hassan@guc.edu.eg'),
  student('Maya Samir Adel', 'maya.samir@student.guc.edu.eg', '61-2408', 'advising', 'CS', 5, '5th Semester - Group 1', 3.05, 'Good Academic Standing', 'Draft', 'salma.hassan@guc.edu.eg')
];
