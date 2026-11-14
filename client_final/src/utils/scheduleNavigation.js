const scheduleNavigationByRole = {
  normalStudent: [
    ['schedules', 'My Schedule'],
    ['schedule-swap', 'Schedule Swap'],
    ['registered-courses', 'Registered Courses'],
    ['scheduling-requests', 'My Requests'],
  ],
  advisingStudent: [
    ['schedules', 'My Schedule'],
    ['registered-courses', 'Registered Courses'],
    ['slot-changes', 'Slot Change'],
    ['scheduling-requests', 'My Requests'],
    ['preferences', 'Scheduling Preferences'],
  ],
  advisor: [
    ['schedules', 'Schedule management'],
    ['registered-courses', 'Registered Courses'],
    ['slot-change-requests', 'Slot Change Requests'],
  ],
  coordinator: [
    ['schedules', 'Schedule management'],
    ['registered-courses', 'Registered Courses'],
    ['slot-change-requests', 'Slot Change Requests'],
  ],
  administrator: [
    ['schedules', 'Schedule management'],
    ['registered-courses', 'Registered Courses'],
  ],
};

export const getScheduleNavigationItems = (role) => scheduleNavigationByRole[role] || [];
