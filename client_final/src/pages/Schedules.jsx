
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { preferencesApi, schedulesApi, studentsApi } from '../services/api.js';

import AdvisorPreferencesPanel from './AdvisorPreferencesPanel.jsx';
import AdvisingDraftPanel from './AdvisingDraftPanel.jsx';
import AdvisingScheduleAssignment from './AdvisingScheduleAssignment.jsx';
import { getPeriodLimitIssues } from '../utils/schedulePeriods.js';
import { formatScheduleTime } from '../utils/scheduleCalendar.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import WeeklyScheduleCalendar from '../components/WeeklyScheduleCalendar.jsx';
import GoogleCalendarButton from '../components/GoogleCalendarButton.jsx';
import useGoogleCalendar from '../hooks/useGoogleCalendar.js';
import SchedulingMyRequests from './SchedulingMyRequests.jsx';
import StudentRequests from './StudentRequests.jsx';
import RegisteredCourses from './RegisteredCourses.jsx';
import ScheduleSwap from './ScheduleSwap.jsx';
import SlotChange from './SlotChange.jsx';
import SchedulingPreferences from './SchedulingPreferences.jsx';
import OfficeHours from './OfficeHours.jsx';
import useDialogFocus from '../hooks/useDialogFocus.js';
import AsyncState from '../components/AsyncState.jsx';

const emptyEntry = () => ({ courseId: '', offeringId: '', slotId: '' });
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ordinal = (number) => `${number}${number % 100 >= 11 && number % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[number % 10] || 'th')}`;
const standardStudyGroupName = (semester, group) => `${ordinal(Number(semester))} Semester - Group ${group}`;

function TodayClassesSummary({ schedule }) {
  const today = WEEKDAYS[new Date().getDay()];
  const entries = (schedule.entries || [])
    .filter((entry) => entry.slot?.day === today)
    .sort((a, b) => String(a.slot.startTime).localeCompare(String(b.slot.startTime)));
  return <section className="today-classes-summary" aria-labelledby="today-classes-heading">
    <div className="today-classes-heading"><span className="today-classes-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M7.5 3.5v4m9-4v4m-13 2h17M8 13h3m-3 3h3m3-3h3"/></svg></span><div><h3 id="today-classes-heading">Today’s classes</h3><span>{today} · {entries.length} {entries.length === 1 ? 'class' : 'classes'}</span></div></div>
    {entries.length ? <ul className="today-classes-list">{entries.map((entry, index) => {
      const type = String(entry.slot.type || '').toLowerCase();
      const sessionClass = type === 'lecture' ? 'lecture' : ['tutorial', 'tut'].includes(type) ? 'tutorial' : ['lab', 'laboratory'].includes(type) ? 'lab' : 'other';
      const sessionLabel = type === 'tut' ? 'Tutorial' : type === 'laboratory' ? 'Lab' : entry.slot.type || 'Class';
      return <li className="today-class-item" key={`${entry.courseCode}-${entry.slot._id || index}`}>
        <time>{formatScheduleTime(entry.slot.startTime)}–{formatScheduleTime(entry.slot.endTime)}</time>
        <span className={`today-class-type type-${sessionClass}`}>{sessionLabel}</span>
        <span className="today-class-course"><strong>{entry.courseCode}</strong><span>{entry.courseName}</span></span>
        <span className="today-class-room">{entry.slot.room || 'Room TBD'}</span>
      </li>;
    })}</ul> : <p className="today-classes-empty">No classes scheduled today.</p>}
  </section>;
}

export default function Schedules({ user, initialStudentTab = 'schedule' }) {
  const { requestConfirmation } = useConfirmation();
  const isCoordinator = user.role === 'coordinator';
  const isAdministrator = user.role === 'administrator';
  const isScheduleManager = ['advisor', 'coordinator'].includes(user.role);
  const isStudent = ['normalStudent', 'advisingStudent'].includes(user.role);
  const isNormalStudent = user.role === 'normalStudent';
  const [terms, setTerms] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [termId, setTermId] = useState('');
  const [major, setMajor] = useState('CS');
  const [semester, setSemester] = useState('1');
  const [studyGroup, setStudyGroup] = useState('');
  const [entries, setEntries] = useState([emptyEntry()]);
  const [studentId, setStudentId] = useState(user.studentId || '');
  const [viewableStudents, setViewableStudents] = useState([]);
  const [viewableStudentsLoading, setViewableStudentsLoading] = useState(['advisor', 'coordinator', 'administrator'].includes(user.role));
  const [viewableStudentsError, setViewableStudentsError] = useState(false);
  const [viewStudentSearch, setViewStudentSearch] = useState('');
  const [viewStudentSearchField, setViewStudentSearchField] = useState('name');
  const [viewStudentSearchOpen, setViewStudentSearchOpen] = useState(false);
  const [activeViewStudentIndex, setActiveViewStudentIndex] = useState(-1);
  const [lookupStudentId, setLookupStudentId] = useState('');
  const [advisingStudentId, setAdvisingStudentId] = useState('');
  const [advisingStudentSearch, setAdvisingStudentSearch] = useState('');
  const [advisingStudentSearchOpen, setAdvisingStudentSearchOpen] = useState(false);
  const [activeAdvisingStudentIndex, setActiveAdvisingStudentIndex] = useState(-1);
  const [draftReviewTerms, setDraftReviewTerms] = useState([]);
  const [draftReviewTermId, setDraftReviewTermId] = useState('');
  const [students, setStudents] = useState([]);
  const [assignStudentId, setAssignStudentId] = useState('');
  const [assignmentGroups, setAssignmentGroups] = useState([]);
  const [assignStudyGroup, setAssignStudyGroup] = useState('');
  const [schedule, setSchedule] = useState(null);
  const googleCalendar = useGoogleCalendar({ enabled: isStudent, termId: schedule?.term?._id });
  const [scheduleStudentName, setScheduleStudentName] = useState('');
  const scheduleViewerRef = useRef(null);
  const [eligibleCourses, setEligibleCourses] = useState([]);
  const [selectedEligibleCourse, setSelectedEligibleCourse] = useState('');
  const [courseSlots, setCourseSlots] = useState([]);
  const [courseSlotsLoading, setCourseSlotsLoading] = useState(false);
  const [slotDetailsOpen, setSlotDetailsOpen] = useState(false);
  const slotsDialogRef = useDialogFocus(slotDetailsOpen, () => setSlotDetailsOpen(false));
  const [selectedSlotByType, setSelectedSlotByType] = useState({});
  const [projectEligibility, setProjectEligibility] = useState(null);
  const [projectSeason, setProjectSeason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [scheduleLoading, setScheduleLoading] = useState(['normalStudent', 'advisingStudent'].includes(user.role));
  const [scheduleError, setScheduleError] = useState(false);
  const [highlightedClassKey] = useState(() => new URLSearchParams(window.location.search).get('scheduleClass') || '');
  const [activeStaffSection, setActiveStaffSection] = useState('draft');
  const [activeStudentTab, setActiveStudentTab] = useState(initialStudentTab);
  const [templatePanelOpen, setTemplatePanelOpen] = useState(false);
  const [assignmentPanelOpen, setAssignmentPanelOpen] = useState(false);
  const [templateBlockingIssues, setTemplateBlockingIssues] = useState([]);
  const [templatePanelMessage, setTemplatePanelMessage] = useState('');
  const [assignmentPanelMessage, setAssignmentPanelMessage] = useState('');
  const templatePanelRef = useDialogFocus(templatePanelOpen, () => setTemplatePanelOpen(false));
  const assignmentPanelRef = useDialogFocus(assignmentPanelOpen, () => setAssignmentPanelOpen(false));
  useEffect(() => { setTemplateBlockingIssues([]); }, [major, semester, studyGroup, termId, entries]);
  const handleDraftEditorChange = useCallback((open) => setActiveStaffSection(open ? 'draft-editor' : 'draft'), []);

  const loadOptions = useCallback(async () => {
    if (!isCoordinator) return;
    try {
      const { data } = await schedulesApi.get('/options');
      setTerms(data.terms); setOfferings(data.offerings);
      const termWithOfferings = data.terms.find((term) => data.offerings.some((offering) => String(offering.term?._id) === String(term._id)));
      setTermId((current) => current || termWithOfferings?._id || data.terms[0]?._id || '');
      const { data: studentData } = await studentsApi.get('/', { params: { studentType: 'normal', accountStatus: 'active' } });
      const normalStudents = studentData.students || [];
      setStudents(normalStudents);
      setAssignStudentId((current) => current || normalStudents[0]?.id || '');
      if (normalStudents[0]) {
        setMajor((current) => current || normalStudents[0].major || 'CS');
        setSemester((current) => current === '1' ? String(normalStudents[0].currentSemester || 1) : current);
      }
      if (!data.offerings.length) setMessage('No published course offerings are available yet. Publish the required offerings to enable template creation and assignment.');
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to load schedule options.'); }
  }, [isCoordinator]);
  useEffect(() => { loadOptions(); }, [loadOptions]);

  useEffect(() => {
    if (!isStudent || !(user.studentId || user._id)) return undefined;
    let active = true;
    const refreshOwnSchedule = async () => {
      setScheduleLoading(true);
      setScheduleError(false);
      try {
        const { data } = await studentsApi.get('/me/schedule');
        if (!active) return;
        setStudentId(user.studentId || user._id);
        setSchedule(data.schedule);
        setScheduleStudentName(data.student.fullName || '');
        setMessage('');
      } catch (error) {
        if (!active) return;
        setSchedule(null);
        setScheduleStudentName('');
        setScheduleError(true);
        if (error.response?.status === 404) setMessage('Your schedule will appear here when your advisor marks it ready for student review. This page checks for updates automatically.');
        else setMessage(error.response?.data?.message || 'Unable to load your schedule.');
      } finally {
        if (active) setScheduleLoading(false);
      }
    };
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') refreshOwnSchedule(); };
    refreshOwnSchedule();
    const interval = user.role === 'advisingStudent' ? window.setInterval(refreshWhenVisible, 5000) : null;
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      if (interval) window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [isStudent, isNormalStudent, user.role, user.studentId, user._id]);

  useEffect(() => {
    if (!['advisor', 'coordinator', 'administrator'].includes(user.role)) return;
    let active = true;
    setViewableStudentsLoading(true);
    setViewableStudentsError(false);
    const rosterRequest = user.role === 'advisor'
      ? studentsApi.get('/advising-roster')
      : studentsApi.get('/', { params: { accountStatus: 'active' } });
    rosterRequest
      .then(({ data }) => { if (active) setViewableStudents((data.students || []).map((student) => ({
        ...student,
        id: String(student.id),
        studentId: student.studentId || '',
        studentType: student.studentType || 'advising'
      }))); })
      .catch(() => { if (active) { setViewableStudents([]); setViewableStudentsError(true); } })
      .finally(() => { if (active) setViewableStudentsLoading(false); });
    return () => { active = false; };
  }, [user.role]);

  const retryStudentRoster = () => {
    setViewableStudentsLoading(true);
    setViewableStudentsError(false);
    const rosterRequest = user.role === 'advisor'
      ? studentsApi.get('/advising-roster')
      : studentsApi.get('/', { params: { accountStatus: 'active' } });
    rosterRequest.then(({ data }) => setViewableStudents((data.students || []).map((student) => ({
      ...student, id: String(student.id), studentId: student.studentId || '', studentType: student.studentType || 'advising'
    })))).catch(() => { setViewableStudents([]); setViewableStudentsError(true); }).finally(() => setViewableStudentsLoading(false));
  };

  useEffect(() => {
    if (!isScheduleManager) return;
    preferencesApi.get('/terms')
      .then(({ data }) => {
        const rows = data.terms || [];
        setDraftReviewTerms(rows);
        setDraftReviewTermId((current) => current || rows[0]?.id || '');
      })
      .catch(() => setDraftReviewTerms([]));
  }, [isScheduleManager]);

  const advisingStudents = viewableStudents.filter((student) => student.studentType === 'advising');
  const studentSearchQuery = advisingStudentSearch.toLowerCase().replace(/[^a-z0-9]/g, '');
  const matchingAdvisingStudents = advisingStudents.filter((student) => `${student.fullName} ${student.studentId} ${student.email || ''}`.toLowerCase().replace(/[^a-z0-9]/g, '').includes(studentSearchQuery));
  const viewStudentSearchQuery = viewStudentSearch.toLowerCase().replace(/[^a-z0-9]/g, '');
  const matchingViewableStudents = viewableStudents.filter((student) => {
    const value = viewStudentSearchField === 'studentId'
      ? student.studentId
      : viewStudentSearchField === 'email' ? student.email : student.fullName;
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(viewStudentSearchQuery);
  });
  const selectedAdvisingStudent = advisingStudents.find((student) => String(student.id) === String(advisingStudentId)) || null;

  const showUpdatedStudentSchedule = useCallback(async (studentRecordId, selectedTermId) => {
    const selected = viewableStudents.find((student) => String(student.id) === String(studentRecordId));
    const identifier = selected?.studentId || studentRecordId;
    const { data } = await studentsApi.get(`/${encodeURIComponent(identifier)}/schedule`, { params: { termId: selectedTermId } });
    setStudentId(identifier);
    setSchedule(data.schedule);
    setScheduleStudentName(data.student.fullName || '');
    setMessage(`${data.student.fullName} · ${data.schedule.term?.name || ''} · ${data.schedule.status}`);
    window.requestAnimationFrame(() => scheduleViewerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [viewableStudents]);

  useEffect(() => {
    if (!isCoordinator || !assignStudentId || !termId) { setAssignmentGroups([]); setAssignStudyGroup(''); return undefined; }
    const selectedStudent = students.find((student) => student.id === assignStudentId);
    if (!selectedStudent?.major || !selectedStudent.currentSemester) { setAssignmentGroups([]); setAssignStudyGroup(''); return undefined; }
    let active = true;
    schedulesApi.get('/templates', { params: { major: selectedStudent.major, semester: selectedStudent.currentSemester, termId } })
      .then(({ data }) => {
        if (!active) return;
        const groups = [...new Set(data.templates.map((template) => template.studyGroup))];
        setAssignmentGroups(groups);
        setAssignStudyGroup((current) => groups.includes(current) ? current : groups.includes(selectedStudent.studyGroup) ? selectedStudent.studyGroup : groups[0] || '');
      })
      .catch(() => { if (active) { setAssignmentGroups([]); setAssignStudyGroup(''); } });
    return () => { active = false; };
  }, [isCoordinator, students, assignStudentId, termId, templates]);

  const loadTemplate = async (showStatus = true, overrides = {}) => {
    const selectedMajor = overrides.major ?? major;
    const selectedSemester = String(overrides.semester ?? semester);
    const selectedStudyGroup = String(overrides.studyGroup ?? studyGroup).trim();
    const selectedTermId = overrides.termId ?? termId;
    if (!selectedTermId || !selectedStudyGroup) { setTemplatePanelMessage('Select a term and enter a study group to load its template.'); return; }
    try {
      const { data } = await schedulesApi.get('/templates', { params: { major: selectedMajor, semester: selectedSemester, studyGroup: selectedStudyGroup, termId: selectedTermId } });
      const found = data.templates[0];
      setEntries(found?.entries.map((entry) => ({ courseId: entry.course?._id, offeringId: entry.offering?._id, slotId: entry.slot })) || [emptyEntry()]);
      setTemplates(data.templates);
      setMajor(selectedMajor); setSemester(selectedSemester); setStudyGroup(selectedStudyGroup); setTermId(selectedTermId);
      setTemplatePanelMessage(showStatus || !found ? (found ? 'Template loaded for editing.' : 'No template exists for this group yet.') : '');
    } catch (error) { setTemplatePanelMessage(error.response?.data?.message || 'Unable to load template.'); }
  };

  const saveTemplate = async (event) => {
    event.preventDefault(); setMessage(''); setTemplatePanelMessage('');
    setTemplateBlockingIssues([]);
    if (!termId || !studyGroup.trim()) { setTemplatePanelMessage('Choose an academic term and enter a study group.'); return; }
    const periodIssues = getPeriodLimitIssues(entries, offerings);
    if (periodIssues.length) { setTemplatePanelMessage(periodIssues.join(' ')); return; }
    if (!termOfferings.length) { setTemplatePanelMessage('No published offerings match this term, major, and semester. Publish the course offerings first.'); return; }
    if (!entries.length || entries.some((entry) => !entry.courseId || !entry.offeringId || !entry.slotId)) {
      setTemplatePanelMessage('Complete the course, offering, and teaching group for every row before saving.');
      return;
    }
    setBusy(true);
    try {
      await schedulesApi.put('/templates', { major, semester: Number(semester), studyGroup: studyGroup.trim(), termId, entries });
      await loadTemplate(false); setMessage('Standard schedule template saved.'); setTemplatePanelOpen(false);
    } catch (error) {
      setTemplatePanelMessage(error.response?.data?.message || 'Unable to save template.');
      const issues = error.response?.data?.blockingIssues;
      setTemplateBlockingIssues(Array.isArray(issues) ? issues : []);
    }
    finally { setBusy(false); }
  };

  const assignTemplate = async (event) => {
    event.preventDefault(); setBusy(true); setMessage(''); setAssignmentPanelMessage('');
    try {
      const { data } = await schedulesApi.put(`/students/${encodeURIComponent(assignStudentId)}/standard-template`, { termId, studyGroup: assignStudyGroup });
      const selectedStudent = students.find((student) => student.id === assignStudentId);
      const scheduleStudentId = selectedStudent?.studentId || assignStudentId;
      const { data: scheduleData } = await studentsApi.get(`/${encodeURIComponent(scheduleStudentId)}/schedule`, { params: { termId } });
      setStudentId(scheduleStudentId);
      setSchedule(scheduleData.schedule);
      setScheduleStudentName(scheduleData.student.fullName || '');
      setMessage(`${data.message} · ${scheduleData.student.fullName} · ${scheduleData.schedule.totalCreditHours} credit hours`);
      setAssignmentPanelOpen(false);
    } catch (error) { setAssignmentPanelMessage(error.response?.data?.message || 'Unable to assign the standard schedule.'); }
    finally { setBusy(false); }
  };

  const viewSchedule = async (event) => {
    event?.preventDefault(); setMessage(''); setScheduleError(false); setScheduleLoading(true); setSchedule(null); setScheduleStudentName('');
    const requestedStudentId = (isScheduleManager || isAdministrator) ? lookupStudentId : studentId;
    if (!requestedStudentId) { setMessage('Search for and select a student first.'); setScheduleLoading(false); return; }
    try {
      const { data } = await studentsApi.get(`/${encodeURIComponent(requestedStudentId)}/schedule`);
      setStudentId(requestedStudentId);
      setSchedule(data.schedule); setScheduleStudentName(data.student.fullName || '');
    if (['advisor', 'coordinator'].includes(user.role) && data.schedule.type === 'advising') {
        const [eligibleData, projectData] = await Promise.all([
          schedulesApi.get(`/advising/${encodeURIComponent(requestedStudentId)}/eligible-courses`, { params: { termId: data.schedule.term?._id } }),
          schedulesApi.get(`/advising/${encodeURIComponent(requestedStudentId)}/bachelor-project-eligibility`)
        ]);
        setEligibleCourses(eligibleData.data.courses || []); setProjectEligibility(projectData.data);
      }
    } catch (error) { setScheduleError(true); setMessage(error.response?.data?.message || 'Unable to load this schedule.'); }
    finally { setScheduleLoading(false); }
  };

  useEffect(() => {
    if (!schedule || !highlightedClassKey) return;
    const [courseCode, day, startTime] = highlightedClassKey.split('|');
    const entry = schedule.entries?.find((item) => item.courseCode === courseCode && item.slot?.day === day && item.slot?.startTime === startTime);
    if (!entry) return;
    window.requestAnimationFrame(() => {
      const matching = Array.from(scheduleViewerRef.current?.querySelectorAll('.schedule-period-entry') || []).find((element) => {
        if (!element.textContent.includes(entry.courseCode) || !element.textContent.includes(formatScheduleTime(entry.slot.startTime))) return false;
        const tableDay = element.closest('tr')?.querySelector('th[scope="row"]')?.textContent?.trim();
        const cardDay = element.closest('.week-day-card')?.querySelector('h3')?.textContent?.trim();
        return (tableDay || cardDay) === entry.slot.day;
      });
      if (matching) {
        matching.style.outline = '3px solid #087eab';
        matching.style.outlineOffset = '3px';
        matching.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }, [schedule, highlightedClassKey]);

  const loadCourseSlots = async (courseId) => {
    setSelectedEligibleCourse(courseId); setCourseSlots([]); setSelectedSlotByType({});
    if (!courseId || !schedule?.term?._id) { setCourseSlotsLoading(false); return; }
    setCourseSlotsLoading(true);
    try { const { data } = await schedulesApi.get(`/advising/${encodeURIComponent(studentId)}/courses/${encodeURIComponent(courseId)}/slots`, { params: { termId: schedule.term._id } }); setCourseSlots(data.slots || []); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load course slots.'); }
    finally { setCourseSlotsLoading(false); }
  };

  const changeAssignedSlot = async (entry) => {
    const slotId = selectedSlotByType[entry.slot.type]; if (!slotId) return;
    setBusy(true);
    try { await schedulesApi.put(`/advising/${encodeURIComponent(studentId)}/slot`, { termId: schedule.term._id, courseId: entry.courseId, componentType: entry.slot.type, slotId }); setSlotDetailsOpen(false); setMessage('Assigned slot changed. The schedule is now a draft and must be reviewed again.'); await viewSchedule(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to change the assigned slot.'); }
    finally { setBusy(false); }
  };

  const removeAssignedSlot = (entry) => {
    requestConfirmation({ action: 'remove', itemName: `${entry.courseCode} ${entry.slot.type} slot`, successMessage: 'Assigned slot removed. The schedule is now a draft and must be reviewed again.', onConfirm: async () => {
      setBusy(true);
      try { await schedulesApi.delete(`/advising/${encodeURIComponent(studentId)}/slot`, { data: { termId: schedule.term._id, courseId: entry.courseId, componentType: entry.slot.type } }); setMessage('Assigned slot removed. The schedule is now a draft and must be reviewed again.'); await viewSchedule(); }
      catch (error) { const text = error.response?.data?.message || 'Unable to remove the assigned slot.'; setMessage(text); throw new Error(text); }
      finally { setBusy(false); }
    } });
  };

  const removeTemplateCourse = (index, courseName) => requestConfirmation({
    action: 'remove', itemName: courseName || `course ${index + 1} from the template`,
    successMessage: `${courseName || 'Course'} removed from the template.`,
    onConfirm: async () => setEntries((current) => current.filter((_, itemIndex) => itemIndex !== index)),
  });

  const addBachelorProject = async () => {
    const season = projectSeason || schedule?.bachelorProjectSeason || schedule?.term?.season; if (!season) return; setBusy(true);
    try { const { data } = await schedulesApi.patch(`/advising/${encodeURIComponent(studentId)}/bachelor-project`, { termId: schedule.term._id, season }); setMessage(data.message); await viewSchedule(); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to add the bachelor project.'); }
    finally { setBusy(false); }
  };

  const downloadSchedule = async () => {
    try {
      const response = await studentsApi.get(`/${encodeURIComponent(studentId)}/schedule/export`, { params: { termId: schedule?.term?._id }, responseType: 'blob' });
      const url = URL.createObjectURL(response.data); const link = document.createElement('a'); link.href = url; link.download = `${user.studentId || 'student'}-${schedule?.status === 'processed' ? 'processed-' : ''}schedule.csv`; link.click(); URL.revokeObjectURL(url);
    } catch (error) { setMessage(error.response?.data?.message || 'Unable to download the processed schedule.'); }
  };

  const changeEntry = (index, field, value) => setEntries((current) => current.map((entry, i) => {
    if (index !== i) return entry;
    const next = { ...entry, [field]: value };
    if (field === 'offeringId') next.courseId = offerings.find((offering) => offering._id === value)?.course?._id || '';
    if (field === 'courseId') { next.offeringId = ''; next.slotId = ''; }
    if (field === 'offeringId') next.slotId = '';
    return next;
  }));

  const termOfferings = offerings.filter((offering) => String(offering.term?._id) === String(termId) && (!offering.eligibleMajors?.length || offering.eligibleMajors.includes(major)) && (!offering.eligibleSemesters?.length || offering.eligibleSemesters.includes(Number(semester))));
  const eligibleCourseChoices = [...new Map(eligibleCourses.map((row) => [String(row.course._id), row])).values()];
  const selectedCourseDetails = [...(schedule?.entries || []).map((entry) => ({ id: entry.courseId, code: entry.courseCode, name: entry.courseName })), ...eligibleCourses.map((row) => ({ id: row.course._id, code: row.course.code, name: row.course.name }))].find((course) => String(course.id) === String(selectedEligibleCourse));
  const templatePeriodIssues = getPeriodLimitIssues(entries, offerings);
  const projectSeasonValue = projectSeason || schedule?.bachelorProjectSeason || (['Winter', 'Spring'].includes(schedule?.term?.season) ? schedule.term.season : '');
  const scheduleActionsAvailable = schedule && (isNormalStudent ? schedule.status === 'processed' : ['readyForStudentReview', 'processed'].includes(schedule.status));
  const googleCalendarToolbar = <GoogleCalendarButton calendar={googleCalendar} syncEnabled={schedule?.status === 'processed'} />;
  const studentTabOrder = isNormalStudent
    ? ['schedule', 'requests', 'registered-courses', 'schedule-swap']
    : ['schedule', 'requests', 'registered-courses', 'slot-changes', 'preferences', 'office-hours'];
  const handleStudentTabKeyDown = (event) => {
    const tabs = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')];
    const currentIndex = tabs.indexOf(event.currentTarget);
    const nextIndex = event.key === 'ArrowRight' ? (currentIndex + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (currentIndex - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0
          : event.key === 'End' ? tabs.length - 1 : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    tabs[nextIndex].focus();
    setActiveStudentTab(tabs[nextIndex].dataset.tabKey || studentTabOrder[nextIndex]);
  };
  const handleStaffTabKeyDown = (event) => {
    const tabs = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(event.currentTarget);
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  };
  const clearScheduleStudent = () => {
    setViewStudentSearch(''); setLookupStudentId(''); setActiveViewStudentIndex(-1);
    setViewStudentSearchOpen(false); setSchedule(null); setScheduleStudentName(''); setMessage(''); setScheduleError(false);
  };
  const getViewStudentSearchValue = (student) => ({
    name: student.fullName,
    studentId: student.studentId,
    email: student.email || ''
  })[viewStudentSearchField];

  return <section className={`schedule-workspace${isStudent ? ' student-schedule-workspace' : ''}${isNormalStudent ? ' normal-student-schedule-workspace' : ''}${isScheduleManager ? ' schedule-management-workspace' : ''}${isCoordinator ? ' coordinator-schedule-workspace' : ''}${activeStaffSection === 'draft-editor' ? ' schedule-editor-open' : ''}`}>
    <div className="admin-heading"><div><span className="admin-eyebrow">{isStudent ? 'STUDENT PORTAL' : 'SCHEDULE MANAGEMENT'}</span><h2>{isStudent ? 'My Schedule' : 'Schedule management'}</h2>
    </div></div>
    {isStudent && <div className="student-schedule-toolbar">
      <div className="schedule-workspace-tabs student-schedule-tabs" role="tablist" aria-label="Student schedule pages">
        {studentTabOrder.map((tabKey) => {
          const labels = { schedule: 'My Schedule', requests: 'My Requests', 'registered-courses': 'Registered Courses', 'schedule-swap': 'Schedule Swap', 'slot-changes': 'Slot Change', preferences: 'Scheduling Preferences', 'office-hours': 'Advisor Appointments' };
          const tabId = `student-${tabKey}-tab`;
          return <button key={tabKey} id={tabId} data-tab-key={tabKey} type="button" role="tab" aria-controls={`student-${tabKey}-panel`} aria-selected={activeStudentTab === tabKey} tabIndex={activeStudentTab === tabKey ? 0 : -1} onKeyDown={handleStudentTabKeyDown} onClick={() => setActiveStudentTab(tabKey)}>{labels[tabKey]}</button>;
        })}
      </div>
      <div className="schedule-header-actions" hidden={activeStudentTab !== 'schedule'}>
        {schedule && <button type="button" className="schedule-print-button" onClick={() => window.print()} aria-label="Print"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/></svg>Print</button>}
        {scheduleActionsAvailable && <button type="button" className="schedule-print-button" onClick={downloadSchedule}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 17v4h14v-4"/></svg>Download</button>}
        {scheduleActionsAvailable && googleCalendarToolbar}
      </div>
    </div>}
    {isScheduleManager && activeStaffSection !== 'draft-editor' && <div className="schedule-workspace-tabs" role="tablist" aria-label="Schedule management sections">
      <>
        <button id="schedule-draft-tab" type="button" role="tab" aria-controls="schedule-draft-panel" aria-selected={activeStaffSection === 'draft'} tabIndex={activeStaffSection === 'draft' ? 0 : -1} onKeyDown={handleStaffTabKeyDown} onClick={() => setActiveStaffSection('draft')}>Draft &amp; Review</button>
        <button id="schedule-view-tab" type="button" role="tab" aria-controls="student-schedule-lookup-panel" aria-selected={activeStaffSection === 'student-schedules'} tabIndex={activeStaffSection === 'student-schedules' ? 0 : -1} onKeyDown={handleStaffTabKeyDown} onClick={() => setActiveStaffSection('student-schedules')}>Student Schedules</button>
        {user.role === 'advisor' && <button id="schedule-office-hours-tab" type="button" role="tab" aria-controls="advisor-office-hours-panel" aria-selected={activeStaffSection === 'office-hours'} tabIndex={activeStaffSection === 'office-hours' ? 0 : -1} onKeyDown={handleStaffTabKeyDown} onClick={() => setActiveStaffSection('office-hours')}>Advisor Appointments</button>}
        {isCoordinator && <button id="schedule-templates-tab" type="button" role="tab" aria-controls="schedule-templates-panel" aria-selected={activeStaffSection === 'templates'} tabIndex={activeStaffSection === 'templates' ? 0 : -1} onKeyDown={handleStaffTabKeyDown} onClick={() => setActiveStaffSection('templates')}>Templates</button>}
      </>
    </div>}
    {message && <div className="admin-message" role="status">{message}</div>}
    {isScheduleManager && <section id="schedule-draft-panel" role="tabpanel" tabIndex={0} hidden={!['draft', 'draft-editor'].includes(activeStaffSection)} className="schedule-management-section schedule-tab-panel" aria-labelledby="schedule-draft-tab" aria-busy={viewableStudentsLoading}>
      {activeStaffSection !== 'draft-editor' && <header className="schedule-management-section-heading"><div><span className="admin-eyebrow">ADVISING WORKFLOW</span><h3 id="advising-tools-heading">Advising schedules</h3></div></header>}
      {activeStaffSection !== 'draft-editor' && <div className="schedule-management-student-picker">
        <div className="admin-field schedule-management-student-search"><label htmlFor="draft-review-student">Select advising student</label><div className="schedule-student-combobox"><input id="draft-review-student" type="search" autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={advisingStudentSearchOpen} aria-controls="draft-review-student-options" aria-activedescendant={activeAdvisingStudentIndex >= 0 && matchingAdvisingStudents[activeAdvisingStudentIndex] ? `draft-review-student-option-${activeAdvisingStudentIndex}` : undefined} aria-describedby="draft-review-student-count" aria-label="Search advising students by name, student ID, or email" value={advisingStudentSearch} placeholder="Search by name, student ID, or email" onFocus={() => setAdvisingStudentSearchOpen(true)} onBlur={() => window.setTimeout(() => setAdvisingStudentSearchOpen(false), 120)} onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setAdvisingStudentSearchOpen(true);
            if (!matchingAdvisingStudents.length) return;
            setActiveAdvisingStudentIndex((current) => event.key === 'ArrowDown'
              ? (current + 1) % matchingAdvisingStudents.length
              : (current <= 0 ? matchingAdvisingStudents.length - 1 : current - 1));
          }
          if (event.key === 'Escape') { setAdvisingStudentSearchOpen(false); setActiveAdvisingStudentIndex(-1); }
          if (event.key === 'Enter') {
            const match = matchingAdvisingStudents[activeAdvisingStudentIndex] || (matchingAdvisingStudents.length === 1 ? matchingAdvisingStudents[0] : null);
            if (!match) return;
            event.preventDefault();
            setAdvisingStudentId(String(match.id));
            setAdvisingStudentSearch(`${match.fullName} · ${match.studentId}`);
            setAdvisingStudentSearchOpen(false);
            setActiveAdvisingStudentIndex(-1);
          }
        }} onChange={(event) => {
          setAdvisingStudentSearch(event.target.value);
          setAdvisingStudentId('');
          setActiveAdvisingStudentIndex(-1);
          setAdvisingStudentSearchOpen(true);
        }} />
          {advisingStudentSearch && <button type="button" className="schedule-student-clear" aria-label="Clear advising student" onMouseDown={(event) => event.preventDefault()} onClick={() => { setAdvisingStudentSearch(''); setAdvisingStudentId(''); setActiveAdvisingStudentIndex(-1); setAdvisingStudentSearchOpen(false); }}>Clear</button>}</div>
          {advisingStudentSearchOpen && <div id="draft-review-student-options" className="schedule-management-student-options" role="listbox" aria-label="Matching advising students">
            {matchingAdvisingStudents.length ? matchingAdvisingStudents.map((student, index) => <button id={`draft-review-student-option-${index}`} type="button" role="option" aria-selected={String(student.id) === String(advisingStudentId)} className={index === activeAdvisingStudentIndex ? 'is-active' : ''} key={student.id} onMouseDown={(event) => event.preventDefault()} onClick={() => {
              setAdvisingStudentId(String(student.id));
              setAdvisingStudentSearch(`${student.fullName} · ${student.studentId}`);
              setAdvisingStudentSearchOpen(false);
              setActiveAdvisingStudentIndex(-1);
            }}><strong>{student.fullName}</strong><span>{student.studentId}</span></button>) : <p>No matching advising students.</p>}
          </div>}
          <span id="draft-review-student-count" className="visually-hidden" role="status" aria-live="polite">{`${matchingAdvisingStudents.length} matching ${matchingAdvisingStudents.length === 1 ? 'student' : 'students'}${activeAdvisingStudentIndex >= 0 ? `; ${matchingAdvisingStudents[activeAdvisingStudentIndex]?.fullName || ''} highlighted` : ''}`}</span>
        </div>
        <div className="admin-field schedule-management-term-field"><label htmlFor="draft-review-term">Academic term</label><select id="draft-review-term" value={draftReviewTermId} onChange={(event) => setDraftReviewTermId(event.target.value)}><option value="">Select term</option>{draftReviewTerms.map((term) => <option key={term.id} value={term.id}>{term.name} · {term.academicYear}</option>)}</select></div>
      </div>}
      <div className="schedule-management-card-stack"><div hidden={activeStaffSection === 'draft-editor'} className="schedule-tab-panel"><AdvisingScheduleAssignment studentId={advisingStudentId} termId={draftReviewTermId} key={`assignment-${advisingStudentId}-${draftReviewTermId}`} /></div><AdvisingDraftPanel studentId={advisingStudentId} termId={draftReviewTermId} studentSummary={selectedAdvisingStudent} key={`draft-${advisingStudentId}-${draftReviewTermId}`} onScheduleUpdated={showUpdatedStudentSchedule} onEditorOpenChange={handleDraftEditorChange} canProcessSchedule canRequestMandatoryRemoval={user.role === 'advisor'} /><div hidden={activeStaffSection === 'draft-editor'} className="schedule-tab-panel"><AdvisorPreferencesPanel student={selectedAdvisingStudent} termId={draftReviewTermId} key={`preferences-${advisingStudentId}-${draftReviewTermId}`} /></div></div>
    </section>}
    {user.role === 'advisor' && <section id="advisor-office-hours-panel" role="tabpanel" tabIndex={0} hidden={activeStaffSection !== 'office-hours'} className="schedule-management-section schedule-tab-panel" aria-labelledby="schedule-office-hours-tab"><OfficeHours user={user} /></section>}
    {isCoordinator && <section id="schedule-templates-panel" role="tabpanel" tabIndex={0} hidden={activeStaffSection !== 'templates'} className="schedule-management-section schedule-tab-panel" aria-labelledby="schedule-templates-tab">
      <header className="schedule-management-section-heading"><div><span className="admin-eyebrow">COORDINATOR TOOLS</span><h3 id="standard-schedules-heading">Standard schedule templates</h3><p>Create and update templates for a major, semester, study group and academic term.</p></div></header>
      <div className="schedule-management-card-stack schedule-template-actions">
        <article className="admin-card schedule-template-action-card"><div><span className="admin-eyebrow">TEMPLATE SETUP</span><h3>Build a standard schedule</h3><p>Choose a major, semester, study group and term, then add published course offerings and teaching groups.</p><div className="schedule-template-summary"><span><small>Major</small><strong>{major}</strong></span><span><small>Semester</small><strong>{semester}</strong></span><span><small>Study group</small><strong>{studyGroup || 'Not selected'}</strong></span><span><small>Academic term</small><strong>{terms.find((term) => String(term._id) === String(termId))?.name || 'Not selected'}</strong></span></div></div><div className="schedule-template-card-actions"><button type="button" className="admin-primary" onClick={() => { setAssignmentPanelOpen(false); setAssignmentPanelMessage(''); setTemplatePanelMessage(''); setTemplateBlockingIssues([]); setTemplatePanelOpen(true); }}>Open template editor</button>{templates.length > 0 && <span className="schedule-template-loaded-status">Existing template loaded</span>}</div></article>
        <article className="admin-card schedule-template-action-card"><div><span className="admin-eyebrow">STUDENT ASSIGNMENT</span><h3>Assign a standard schedule</h3><p>Apply a matching group template to a normal student. Their schedule can be replaced by assigning again.</p><div className="schedule-template-summary"><span><small>Normal students</small><strong>{students.length}</strong></span><span><small>Available groups</small><strong>{assignmentGroups.length}</strong></span><span><small>Selected term</small><strong>{terms.find((term) => String(term._id) === String(termId))?.name || 'Not selected'}</strong></span></div></div><div className="schedule-template-card-actions"><button type="button" className="admin-primary" onClick={() => { setTemplatePanelOpen(false); setTemplatePanelMessage(''); setTemplateBlockingIssues([]); setAssignmentPanelMessage(''); setAssignmentPanelOpen(true); }}>Open assignment panel</button></div></article>
      </div>
      {templatePanelOpen && <div className="filter-menu-overlay schedule-template-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setTemplatePanelOpen(false); }}><aside ref={templatePanelRef} tabIndex={-1} className="filter-menu-panel schedule-template-drawer" role="dialog" aria-modal="true" aria-labelledby="schedule-template-editor-title"><header className="filter-menu-header"><div><span className="admin-eyebrow">TEMPLATE SETUP</span><h2 id="schedule-template-editor-title">Build a standard schedule</h2><p>Define the student group and its published course sections.</p></div><button type="button" className="filter-menu-close" aria-label="Close template editor" onClick={() => setTemplatePanelOpen(false)}>×</button></header><div className="filter-menu-content schedule-template-panel-content"><form className="admin-form admin-template" onSubmit={saveTemplate}>
      <div className="admin-form-grid">
        <label className="admin-field">Major<select value={major} onChange={(e) => setMajor(e.target.value)}><option>CS</option><option>DMET</option></select></label>
        <label className="admin-field">Semester<select value={semester} onChange={(e) => setSemester(e.target.value)}>{Array.from({ length: 10 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}</select></label>
        <label className="admin-field">Study group<input value={studyGroup} onChange={(e) => setStudyGroup(e.target.value)} required placeholder="e.g. 5th Semester - Group 1" /></label>
        <label className="admin-field">Academic term<select value={termId} onChange={(e) => setTermId(e.target.value)} required>{terms.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.academicYear}</option>)}</select></label>
      </div>
      <button type="button" className="admin-secondary" onClick={loadTemplate}>Load existing template</button>
      {templatePanelMessage && <div className="admin-message" role="alert">{templatePanelMessage}</div>}
      {templateBlockingIssues.length > 0 && <div className="admin-message schedule-template-blocking-issues" role="alert"><strong>Complete these required courses and teaching groups:</strong><ul>{templateBlockingIssues.map((issue, index) => <li key={`${issue}-${index}`}>{issue}</li>)}</ul></div>}
      <div className="admin-slot-heading"><h4>Course teaching groups</h4><button type="button" className="admin-secondary" onClick={() => setEntries((current) => [...current, emptyEntry()])}>Add course</button></div>
      <p className="schedule-period-limit-hint">Each day has five periods: 8:15–9:45, 10:00–11:30, 11:45–1:15, 1:45–3:15 and 3:45–5:15. Courses at the same time count as one period.</p>
      {templatePeriodIssues.length > 0 && <div className="admin-message schedule-period-limit-error" role="alert">{templatePeriodIssues.join(' ')}</div>}
      {entries.map((entry, index) => {
        const available = termOfferings.filter((offering) => !entry.courseId || String(offering.course?._id) === String(entry.courseId));
        const selectedOffering = offerings.find((offering) => offering._id === entry.offeringId);
        return <fieldset className="admin-slot" key={index}><legend>Course {index + 1}</legend>
          <div className="admin-form-grid">
            <label className="admin-field">Published offering<select value={entry.offeringId} onChange={(e) => changeEntry(index, 'offeringId', e.target.value)}><option value="">Select offering</option>{available.map((offering) => <option key={offering._id} value={offering._id}>{offering.course?.code} · {offering.course?.name}</option>)}</select></label>
            <label className="admin-field">Lecture / tutorial / lab group<select value={entry.slotId} onChange={(e) => changeEntry(index, 'slotId', e.target.value)} disabled={!selectedOffering}><option value="">Select group</option>{selectedOffering?.slots?.map((slot) => <option key={slot._id} value={slot._id}>{slot.type} {slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {slot.room}</option>)}</select></label>
          </div><button type="button" className="admin-remove" onClick={() => removeTemplateCourse(index, selectedOffering?.course?.code)} aria-label="Remove course">Remove</button>
        </fieldset>;
      })}
      <button className="admin-primary" disabled={busy || !entries.length || templatePeriodIssues.length > 0}>Save template</button>
      {templates.length > 0 && <p>Existing template loaded.</p>}
      </form></div></aside></div>}
      {assignmentPanelOpen && <div className="filter-menu-overlay schedule-template-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAssignmentPanelOpen(false); }}><aside ref={assignmentPanelRef} tabIndex={-1} className="filter-menu-panel schedule-template-drawer schedule-assignment-drawer" role="dialog" aria-modal="true" aria-labelledby="schedule-template-assignment-title"><header className="filter-menu-header"><div><span className="admin-eyebrow">STUDENT ASSIGNMENT</span><h2 id="schedule-template-assignment-title">Assign a standard schedule</h2><p>Choose a normal student, term and matching group.</p></div><button type="button" className="filter-menu-close" aria-label="Close assignment panel" onClick={() => setAssignmentPanelOpen(false)}>×</button></header><div className="filter-menu-content schedule-template-panel-content"><form className="admin-form" onSubmit={assignTemplate}>
        {assignmentPanelMessage && <div className="admin-message" role="alert">{assignmentPanelMessage}</div>}
        <div className="schedule-viewer-controls"><label className="admin-field">Normal student<select value={assignStudentId} onChange={(event) => setAssignStudentId(event.target.value)} required><option value="">Select student</option>{students.map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.studentId}</option>)}</select></label><label className="admin-field">Term<select value={termId} onChange={(event) => setTermId(event.target.value)} required>{terms.map((term) => <option key={term._id} value={term._id}>{term.name} · {term.academicYear}</option>)}</select></label><label className="admin-field">Standard schedule group<select value={assignStudyGroup} onChange={(event) => setAssignStudyGroup(event.target.value)} required disabled={!assignmentGroups.length}><option value="">{assignmentGroups.length ? 'Select group' : 'No templates for this student and term'}</option>{assignmentGroups.map((group) => <option key={group} value={group}>{group}</option>)}</select></label><button className="admin-primary" disabled={busy || !assignStudentId || !assignStudyGroup}>Assign or reassign</button></div>
      </form></div></aside></div>}
    </section>}
    {(isStudent || isScheduleManager || isAdministrator) && <section id={isStudent ? 'student-schedule-panel' : 'student-schedule-lookup-panel'} role={isStudent || isScheduleManager ? 'tabpanel' : undefined} tabIndex={isStudent || isScheduleManager ? 0 : undefined} hidden={isStudent ? activeStudentTab !== 'schedule' : isScheduleManager && activeStaffSection !== 'student-schedules'} className="schedule-management-section schedule-tab-panel" aria-labelledby={isStudent ? 'student-schedule-tab' : isScheduleManager ? 'schedule-view-tab' : 'student-schedule-lookup-heading'} aria-busy={scheduleLoading || viewableStudentsLoading}>
      {!isStudent && <header className="schedule-management-section-heading"><div><span className="admin-eyebrow">SCHEDULE LOOKUP</span><h3 id="student-schedule-lookup-heading">Find a student schedule</h3>{isAdministrator && <span className="schedule-read-only-badge" aria-label="Read-only schedule view">Read-only</span>}</div></header>}
      <div className="schedule-management-card-stack">
    <form className={`admin-card schedule-viewer${isStudent ? ' student-schedule-viewer' : ''}`} ref={scheduleViewerRef} onSubmit={viewSchedule} aria-busy={scheduleLoading}>
      {!isStudent && <div className="schedule-viewer-controls">
        {['advisor', 'coordinator', 'administrator'].includes(user.role) ? <div className="admin-field schedule-management-student-search">
          <label htmlFor="schedule-lookup-student">Find a student</label>
          <div className="schedule-student-combobox"><input id="schedule-lookup-student" type="search" autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={viewStudentSearchOpen} aria-controls="schedule-lookup-student-options" aria-activedescendant={activeViewStudentIndex >= 0 && matchingViewableStudents[activeViewStudentIndex] ? `schedule-lookup-option-${activeViewStudentIndex}` : undefined} aria-describedby="schedule-lookup-result-count" value={viewStudentSearch} onFocus={() => setViewStudentSearchOpen(true)} onBlur={() => window.setTimeout(() => setViewStudentSearchOpen(false), 120)} onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setViewStudentSearchOpen(true);
              setActiveViewStudentIndex((current) => {
                const count = matchingViewableStudents.length;
                if (!count) return -1;
                return event.key === 'ArrowDown' ? (current + 1) % count : (current <= 0 ? count - 1 : current - 1);
              });
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              clearScheduleStudent();
            }
            if (event.key === 'Enter') {
              const match = matchingViewableStudents[activeViewStudentIndex] || (matchingViewableStudents.length === 1 ? matchingViewableStudents[0] : null);
              if (match) {
                event.preventDefault();
                setLookupStudentId(match.studentId);
                setStudentId(match.studentId);
                setViewStudentSearch(getViewStudentSearchValue(match));
                setViewStudentSearchOpen(false);
              }
            }
          }} onChange={(event) => {
            setViewStudentSearch(event.target.value);
            setLookupStudentId(''); setActiveViewStudentIndex(-1); setSchedule(null); setScheduleStudentName(''); setMessage('');
            setViewStudentSearchOpen(true);
          }} placeholder={`Search by ${viewStudentSearchField === 'studentId' ? 'student ID' : viewStudentSearchField}`} aria-label={`Search students by ${viewStudentSearchField === 'studentId' ? 'student ID' : viewStudentSearchField}`} /><select aria-label="Search by" value={viewStudentSearchField} onChange={(event) => { setViewStudentSearchField(event.target.value); setViewStudentSearch(''); setLookupStudentId(''); setActiveViewStudentIndex(-1); setViewStudentSearchOpen(false); setSchedule(null); setScheduleStudentName(''); setMessage(''); }}><option value="name">Name</option><option value="studentId">Student ID</option><option value="email">Email</option></select>{viewStudentSearch && <button type="button" className="schedule-student-clear" aria-label="Clear selected student" onMouseDown={(event) => event.preventDefault()} onClick={clearScheduleStudent}>Clear</button>}</div>
          {viewStudentSearchOpen && <div id="schedule-lookup-student-options" className="schedule-management-student-options" role="listbox" aria-label="Matching students">
            {matchingViewableStudents.length ? matchingViewableStudents.map((student, index) => <button type="button" role="option" id={`schedule-lookup-option-${index}`} aria-selected={index === activeViewStudentIndex} key={student.id} onMouseDown={(event) => event.preventDefault()} onClick={() => {
              setLookupStudentId(student.studentId);
              setStudentId(student.studentId);
              setViewStudentSearch(getViewStudentSearchValue(student));
              setSchedule(null); setScheduleStudentName(''); setMessage('');
              setViewStudentSearchOpen(false);
            }}><strong>{student.fullName}</strong><span>{viewStudentSearchField === 'email' ? student.email : student.studentId}{user.role === 'coordinator' ? ` · ${student.studentType === 'normal' ? 'Normal student' : 'Advising student'}` : ''}</span></button>) : <p>No matching students.</p>}
          </div>}
          <span id="schedule-lookup-result-count" className="visually-hidden" role="status" aria-live="polite">{viewableStudentsLoading ? 'Loading students.' : viewableStudentsError ? 'Could not load the student list.' : `${matchingViewableStudents.length} matching ${matchingViewableStudents.length === 1 ? 'student' : 'students'}${activeViewStudentIndex >= 0 ? `; ${matchingViewableStudents[activeViewStudentIndex]?.fullName || ''} selected` : ''}`}</span>
        </div> : <label className="admin-field">Student ID<input value={studentId} onChange={(e) => setStudentId(e.target.value)} required inputMode="numeric" pattern="[0-9]{2}-[0-9]{4,5}" title="Enter the student number, for example 61-20001." placeholder="e.g. 61-20001" /></label>}
        <button className="admin-primary" type="submit" disabled={scheduleLoading || (['advisor', 'coordinator', 'administrator'].includes(user.role) && !lookupStudentId)}>{scheduleLoading ? 'Loading…' : 'View schedule'}</button>
      </div>}
      {viewableStudentsLoading && !isStudent && <div className="directory-loading-state" role="status"><span className="directory-loading-spinner" aria-hidden="true"/><span><strong>Loading students</strong><small>Preparing the schedule lookup…</small></span></div>}
      {viewableStudentsError && !isStudent && <div className="admin-message" role="alert"><span>Unable to load the student list.</span><button type="button" className="admin-secondary" onClick={retryStudentRoster}>Retry</button></div>}
      {!viewableStudentsLoading && !viewableStudentsError && !viewableStudents.length && !isStudent && <p className="schedule-lookup-empty">No students are available to view.</p>}
      {isAdministrator && !lookupStudentId && !viewableStudentsLoading && !viewableStudentsError && <p className="schedule-lookup-empty">Search for a student to view their schedule.</p>}
      {scheduleLoading && <AsyncState loading loadingText={isStudent ? 'Loading your schedule…' : 'Loading schedule…'} />}
      {scheduleError && <AsyncState error={message || 'Unable to load this schedule.'} onRetry={viewSchedule} />}
      {isStudent && schedule && <TodayClassesSummary schedule={schedule} />}
      {schedule?.periodLimitIssues?.length > 0 && <div className="admin-message schedule-period-limit-error" role="status">This saved schedule has more than 5 periods on some days. It is shown in full while the schedule is being corrected: {schedule.periodLimitIssues.map((issue) => `${issue.day} (${issue.count})`).join(', ')}.</div>}
      {schedule && <div className="schedule-print-area"><div className="schedule-print-title"><div className="schedule-print-title-heading"><h2>{isAdministrator ? 'Student schedule' : isStudent ? 'My Schedule' : 'Student schedule'}</h2>{isScheduleManager && <button type="button" className="schedule-print-button" onClick={() => window.print()} aria-label="Print schedule"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/></svg>Print Schedule</button>}</div><p>{scheduleStudentName} · {schedule.term?.name || ''}{isAdministrator ? ' · Read-only' : ''}</p></div><WeeklyScheduleCalendar schedule={schedule} onRemove={['advisor', 'coordinator'].includes(user.role) && schedule.type === 'advising' ? removeAssignedSlot : undefined} removing={busy} /></div>}
      {schedule && ['advisor', 'coordinator'].includes(user.role) && schedule.type === 'advising' && <div className="admin-card schedule-advising-detail-card">
        <h3>Eligible courses and teaching slots</h3>
        {eligibleCourseChoices.length > 0 ? <div className="admin-table-wrap"><table className="admin-table schedule-advising-table eligible-courses-table"><thead><tr><th>Eligible course</th><th>Type</th><th>Credit hours</th><th>Action</th></tr></thead><tbody>{eligibleCourseChoices.map((row) => <tr key={row.course._id}><td><strong>{row.course.code}</strong><br />{row.course.name}</td><td>{row.course.category}</td><td>{row.course.creditHours}</td><td><button className="admin-secondary" type="button" onClick={() => { setSlotDetailsOpen(true); loadCourseSlots(String(row.course._id)); }}>View slots</button></td></tr>)}</tbody></table></div> : <p>No additional courses are eligible for this student in the selected term.</p>}
        <label className="admin-field">Choose course to inspect slots<select value={selectedEligibleCourse} onChange={(event) => { const courseId = event.target.value; setSlotDetailsOpen(Boolean(courseId)); loadCourseSlots(courseId); }}><option value="">Select a course</option>{[...new Map([...schedule.entries.map((entry) => ({ id: entry.courseId, code: entry.courseCode, name: entry.courseName })), ...eligibleCourses.map((row) => ({ id: row.course._id, code: row.course.code, name: row.course.name }))].map((course) => [String(course.id), course])).values()].map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}</select></label>
        {slotDetailsOpen && <div className="advisor-info-modal-overlay" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setSlotDetailsOpen(false); }}><section ref={slotsDialogRef} tabIndex={-1} className="admin-card advisor-info-modal schedule-slots-modal" role="dialog" aria-modal="true" aria-labelledby="schedule-slots-modal-title" onClick={(event) => event.stopPropagation()}>
          <header className="advisor-info-modal-heading"><div><span className="admin-eyebrow">SCHEDULE MANAGEMENT</span><h3 id="schedule-slots-modal-title">{selectedCourseDetails ? `${selectedCourseDetails.code} · ${selectedCourseDetails.name}` : 'Teaching slots'}</h3><p>Available teaching slots for {schedule.term?.name || 'the selected term'}.</p></div><button type="button" className="slot-change-modal-close" aria-label="Close teaching slots" onClick={() => setSlotDetailsOpen(false)}>×</button></header>
          {courseSlotsLoading ? <p>Loading teaching slots…</p> : courseSlots.length > 0 ? <div className="admin-table-wrap"><table className="admin-table schedule-advising-table eligible-slots-table"><thead><tr><th>Component</th><th>Group</th><th>Day and time</th><th>Room</th><th>Remaining capacity</th></tr></thead><tbody>{courseSlots.map((slot) => <tr key={slot._id}><td>{slot.type}</td><td>{slot.groupNumber}</td><td>{slot.day} · {slot.startTime}–{slot.endTime}</td><td>{slot.room}</td><td>{slot.remainingCapacity}</td></tr>)}</tbody></table></div> : <p>No published teaching slots are available for this course.</p>}
          {schedule.entries.filter((entry) => String(entry.courseId) === String(selectedEligibleCourse)).map((entry) => <div className="admin-form-grid" key={entry.slot._id}>
          <p className="admin-field">Change {entry.slot.type} · currently {entry.slot.groupNumber} · {entry.slot.day} {entry.slot.startTime}–{entry.slot.endTime}</p>
          <label className="admin-field">Available {entry.slot.type} slot<select value={selectedSlotByType[entry.slot.type] || ''} onChange={(event) => setSelectedSlotByType((current) => ({ ...current, [entry.slot.type]: event.target.value }))}><option value="">Choose a slot</option>{courseSlots.filter((slot) => slot.type === entry.slot.type && (slot.remainingCapacity > 0 || String(slot._id) === String(entry.slot._id))).map((slot) => <option key={slot._id} value={slot._id}>{slot.groupNumber} · {slot.day} {slot.startTime}–{slot.endTime} · {slot.remainingCapacity} seats</option>)}</select></label>
          <button className="admin-secondary" type="button" disabled={busy || !selectedSlotByType[entry.slot.type]} onClick={() => changeAssignedSlot(entry)}>Change slot</button>
          </div>)}
        </section></div>}
      </div>}
      {schedule && ['advisor', 'coordinator'].includes(user.role) && schedule.type === 'advising' && projectEligibility && <section className={`admin-card bachelor-project-card${projectEligibility.eligible ? ' is-eligible' : ' is-ineligible'}`}>
        <header className="bachelor-project-heading"><div><span className="admin-eyebrow">ADVISING</span><h3>Bachelor Project</h3></div><span className="bachelor-project-status">{projectEligibility.eligible ? 'Eligible' : 'Not eligible'}</span></header>
        {projectEligibility.eligible ? <>
          <p className="bachelor-project-summary">The student meets the academic requirements for the Bachelor Project.</p>
          {schedule.bachelorProjectSeason && <div className="bachelor-project-current">Currently included in the <strong>{schedule.bachelorProjectSeason}</strong> term.</div>}
          {['Winter', 'Spring'].includes(schedule.term?.season) ? <div className="bachelor-project-actions"><label className="admin-field">Project season<select value={projectSeasonValue} onChange={(event) => setProjectSeason(event.target.value)}><option value="">Choose season</option><option value="Winter" disabled={schedule.term.season !== 'Winter'}>Winter</option><option value="Spring" disabled={schedule.term.season !== 'Spring'}>Spring</option></select></label><button type="button" className="admin-primary" disabled={busy || !projectSeasonValue || projectSeasonValue !== schedule.term.season} onClick={addBachelorProject}>{busy ? 'Saving…' : schedule.bachelorProjectSeason ? 'Update project season' : 'Add bachelor project'}</button></div> : <div className="bachelor-project-term-note">The project can be added in a Winter or Spring term. The selected term is {schedule.term?.season || 'unspecified'}.</div>}
        </> : <>
          <p className="bachelor-project-summary">The student does not meet the current academic requirements.</p>
          <div className="bachelor-project-metrics"><div><strong>{projectEligibility.missingCourses.length + projectEligibility.missingEnglishCourses.length}</strong><span>Required courses remaining</span></div><div><strong>{projectEligibility.failedCourseCount}</strong><span>Failed courses from semesters 1–6</span></div></div>
        </>}
        <details className="bachelor-project-policy"><summary>Additional course allowance</summary><p>A bachelor student may take up to four additional courses with the project: at most two core courses and two humanities. Humanities include German courses, Seminar, Introduction to Management and Project Management. Additional courses follow the extra-hours approval and payment workflow.</p></details>
      </section>}
    </form>
      </div>
    </section>}
    {isStudent && <>
      <section id="student-requests-panel" role="tabpanel" tabIndex={0} hidden={activeStudentTab !== 'requests'} className="schedule-student-requests-panel" aria-labelledby="student-requests-tab"><SchedulingMyRequests user={user} embedded /><StudentRequests user={user} embedded /></section>
      <section id="student-registered-courses-panel" role="tabpanel" tabIndex={0} hidden={activeStudentTab !== 'registered-courses'} className="schedule-student-tab-panel" aria-labelledby="student-registered-courses-tab"><RegisteredCourses user={user} /></section>
      {isNormalStudent && <section id="student-schedule-swap-panel" role="tabpanel" tabIndex={0} hidden={activeStudentTab !== 'schedule-swap'} className="schedule-student-tab-panel" aria-labelledby="student-schedule-swap-tab"><ScheduleSwap user={user} /></section>}
      {!isNormalStudent && <>
        <section id="student-slot-changes-panel" role="tabpanel" tabIndex={0} hidden={activeStudentTab !== 'slot-changes'} className="schedule-student-tab-panel" aria-labelledby="student-slot-changes-tab"><SlotChange user={user} /></section>
        <section id="student-preferences-panel" role="tabpanel" tabIndex={0} hidden={activeStudentTab !== 'preferences'} className="schedule-student-tab-panel" aria-labelledby="student-preferences-tab"><SchedulingPreferences /></section>
        <section id="student-office-hours-panel" role="tabpanel" tabIndex={0} hidden={activeStudentTab !== 'office-hours'} className="schedule-student-tab-panel" aria-labelledby="student-office-hours-tab"><OfficeHours user={user} /></section>
      </>}
    </>}
  </section>;
}
