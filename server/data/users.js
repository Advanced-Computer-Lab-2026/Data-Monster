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

const staff = (fullName, email, role) => ({ fullName, email, password, role, isActive: true });

const student = (fullName, email, studentId, studentType, major, currentSemester, studyGroup, gpa, academicStanding, workflowStatus, assignedAdvisorEmail, isActive = true) => ({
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
  ...(assignedAdvisorEmail ? { assignedAdvisorEmail } : {})
});

module.exports = [
  staff('Dr. Salma Hassan', 'advisor@guc.edu.eg', 'advisor'),
  staff('Dr. Khaled Amin', 'dr.khaled.amin@guc.edu.eg', 'advisor'),
  staff('Dr. Rana Youssef', 'dr.rana.youssef@guc.edu.eg', 'advisor'),
  staff('Dr. Ahmed Fathy', 'dr.ahmed.fathy@guc.edu.eg', 'advisor'),
  staff('Dr. Dina Saber', 'dr.dina.saber@guc.edu.eg', 'advisor'),
  staff('Nour El Masry', 'nour.elmasry@guc.edu.eg', 'coordinator'),
  staff('Omar Farouk', 'admin@guc.edu.eg', 'administrator'),

  student('Mariam Adel Hassan', 'mariam.adel@student.guc.edu.eg', '61-2101', 'advising', 'CS', 5, '5th Semester - Group 1', 2.74, 'Good Academic Standing', 'Not Started', 'advisor@guc.edu.eg'),
  student('Youssef Tarek Nabil', 'youssef.tarek@student.guc.edu.eg', '61-2102', 'advising', 'CS', 6, '6th Semester - Group 2', 1.88, 'Probation', 'Draft', 'dr.khaled.amin@guc.edu.eg'),
  student('Jana Samir Fawzy', 'jana.samir@student.guc.edu.eg', '61-2103', 'advising', 'DMET', 5, '5th Semester - Group 1', 3.12, 'Good Academic Standing', 'Ready for Student Review', 'dr.rana.youssef@guc.edu.eg'),
  student('Karim Hany Adel', 'karim.hany@student.guc.edu.eg', '61-2104', 'advising', 'CS', 7, '7th Semester - Group 1', 2.56, 'Good Academic Standing', 'Pending Approval', 'dr.ahmed.fathy@guc.edu.eg'),
  student('Laila Mostafa Eid', 'laila.mostafa@student.guc.edu.eg', '61-2105', 'advising', 'DMET', 6, '6th Semester - Group 2', 1.94, 'Probation', 'Awaiting Payment Choice', 'dr.dina.saber@guc.edu.eg'),
  student('Adham Sherif Ali', 'adham.sherif@student.guc.edu.eg', '61-2106', 'advising', 'CS', 8, '8th Semester - Group 1', 2.91, 'Good Academic Standing', 'Ready to Process', 'advisor@guc.edu.eg'),
  student('Sara Wael Nassar', 'sara.wael@student.guc.edu.eg', '61-2107', 'advising', 'DMET', 7, '7th Semester - Group 2', 3.35, 'Good Academic Standing', 'Processed', 'dr.khaled.amin@guc.edu.eg'),
  student('Ziad Emad Saleh', 'ziad.emad@student.guc.edu.eg', '61-2108', 'advising', 'CS', 9, '9th Semester - Group 1', 2.63, 'Good Academic Standing', 'Change Request Pending', 'dr.rana.youssef@guc.edu.eg'),
  student('Nada Amr Saad', 'nada.amr@student.guc.edu.eg', '61-2109', 'advising', 'DMET', 10, '10th Semester - Group 1', 3.06, 'Good Academic Standing', 'Not Started', 'dr.ahmed.fathy@guc.edu.eg'),
  student('Mostafa Rami Yassin', 'mostafa.rami@student.guc.edu.eg', '61-2110', 'advising', 'CS', 10, '10th Semester - Group 2', 2.48, 'Good Academic Standing', 'Draft', 'dr.dina.saber@guc.edu.eg'),

  student('Test Student', 'student@student.guc.edu.eg', '61-2001', 'normal', 'CS', 5, '5th Semester - Group 1', 3.1, 'Good Academic Standing', 'Schedule Assigned'),
  student('Heba Fathy Saleh', 'heba.fathy@student.guc.edu.eg', '61-2002', 'normal', 'DMET', 5, '5th Semester - Group 2', 2.82, 'Good Academic Standing', 'Schedule Assigned'),
  student('Mazen Adel Mostafa', 'mazen.adel@student.guc.edu.eg', '61-2003', 'normal', 'CS', 6, '6th Semester - Group 1', 2.67, 'Good Academic Standing', 'Swap Request Open'),
  student('Inactive Test Student', 'inactive@student.guc.edu.eg', '61-2004', 'normal', 'DMET', 6, '6th Semester - Group 2', 2.51, 'Good Academic Standing', 'Schedule Assigned', undefined, false)
];
