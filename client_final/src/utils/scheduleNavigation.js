const scheduleNavigationByRole = {
  normalStudent: [
    ['schedules', 'My Schedule'],
    ['registered-courses', 'Registered Courses'],
    ['schedule-swap', 'Schedule Swap'],
  ],
  advisingStudent: [
    ['schedules', 'My Schedule'],
    ['registered-courses', 'Registered Courses'],
    ['slot-changes', 'Slot Change'],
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
