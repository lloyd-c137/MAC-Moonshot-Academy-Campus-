import assert from 'node:assert/strict';
import { calendarSourceKey, fixedScheduleForDay, seiueScheduleForDay, type FixedScheduleDocument } from '../src/features/tab/calendar';
import { displayViewModel } from '../src/features/tab/display/model';

const date = '2026-12-07';
const fixed: FixedScheduleDocument = {
  schemaVersion: 1,
  source: { type: 'fixed', mode: 'demo' },
  timezone: 'Asia/Shanghai',
  validFrom: '2026-12-01',
  validThrough: '2026-12-31',
  weekAnchor: date,
  anchorWeekPattern: 'odd',
  dataState: 'valid',
  fetchedAt: '2026-12-07T00:00:00.000Z',
  rules: [
    { id: 'm104-a', roomId: 'M104', title: '第一节', weekday: 1, startsOn: '2026-12-01', endsOn: '2026-12-31', start: '08:30', end: '09:30' },
    { id: 'm104-b', roomId: 'M104', title: '第二节', weekday: 1, startsOn: '2026-12-01', endsOn: '2026-12-31', start: '09:30', end: '10:00' },
    { id: 'm104-odd', roomId: 'M104', title: '单双周课程', weekday: 1, startsOn: '2026-12-01', endsOn: '2026-12-31', start: '10:50', end: '11:20', weekPattern: 'odd' },
    { id: 'm104-cancel', roomId: 'M104', title: '取消课', weekday: 1, startsOn: '2026-12-01', endsOn: '2026-12-31', start: '13:00', end: '14:00' },
    { id: 'm103-move', roomId: 'M103', title: '调入课程', weekday: 1, startsOn: '2026-12-01', endsOn: '2026-12-31', start: '14:00', end: '15:00' },
  ],
  exceptions: [
    { id: 'ex-cancel', roomId: 'M104', date, type: 'cancel', ruleId: 'm104-cancel' },
    { id: 'ex-move', roomId: 'M103', date, type: 'move', ruleId: 'm103-move', destinationRoomId: 'M104' },
    { id: 'ex-add', roomId: 'M104', date, type: 'add', title: '临时活动', start: '12:20', end: '12:40' },
  ],
};

const day = fixedScheduleForDay(fixed, 'M104', date);
assert.equal(day.dataState, 'valid');
assert.equal(displayViewModel(day, '08:29').state, 'before');
assert.equal(displayViewModel(day, '08:30').rows.find((row) => row.id === 'm104-a:2026-12-07')?.emphasis, 'current');
assert.equal(displayViewModel(day, '09:30').rows.find((row) => row.id === 'm104-b:2026-12-07')?.emphasis, 'current');
assert.equal(displayViewModel(day, '10:50').rows.find((row) => row.id === 'm104-odd:2026-12-07')?.emphasis, 'current');
assert.ok(day.lessons.some((lesson) => lesson.status === 'cancelled' && lesson.id === 'm104-cancel:2026-12-07'));
assert.ok(day.lessons.some((lesson) => lesson.movedFromRoomId === 'M103' && lesson.roomId === 'M104'));
assert.ok(fixedScheduleForDay(fixed, 'M103', date).lessons.some((lesson) => lesson.status === 'moved_out' && lesson.movedToRoomId === 'M104'));
assert.ok(day.lessons.some((lesson) => lesson.id === 'ex-add'));
assert.equal(fixedScheduleForDay(fixed, 'M104', '2026-12-14').lessons.some((lesson) => lesson.title === '单双周课程'), false);
assert.equal(fixedScheduleForDay(fixed, 'M104', '2027-01-04').dataState, 'unavailable');
assert.equal(fixedScheduleForDay({ ...fixed, dataState: 'stale' }, 'M104', date).dataState, 'stale');

const equivalentSeiue = seiueScheduleForDay({
  schemaVersion: 1,
  mode: 'demo',
  roomId: 'M104',
  date,
  timezone: 'Asia/Shanghai',
  dataState: 'valid',
  lessons: day.lessons,
});
for (const time of ['08:29', '08:30', '09:30', '10:50', '11:20', '12:20', '15:00']) {
  const fixedView = displayViewModel(day, time);
  const seiueView = displayViewModel(equivalentSeiue, time);
  assert.equal(fixedView.state, seiueView.state, `state differs at ${time}`);
  assert.deepEqual(fixedView.rows, seiueView.rows, `course display differs at ${time}`);
}
assert.equal(equivalentSeiue.source.type, 'seiue');
assert.equal(calendarSourceKey('fixed', 'M104', 'course-123'), 'fixed:M104:course-123');
assert.equal(calendarSourceKey('fixed', 'M104', 'course-123'), calendarSourceKey('fixed', 'M104', 'course-123'));
assert.throws(() => calendarSourceKey('fixed', '', 'course-123'), /required/);
assert.throws(() => fixedScheduleForDay({ ...fixed, exceptions: [{ id: 'bad', roomId: 'M104', date, type: 'cancel' }] }, 'M104', date), /identify the recurring rule/);

const overlapDay = fixedScheduleForDay({ ...fixed, exceptions: [...fixed.exceptions, { id: 'ex-overlap', roomId: 'M104', date, type: 'add', title: '重叠', start: '09:00', end: '09:45' }] }, 'M104', date);
assert.equal(displayViewModel(overlapDay, '09:10').state, 'conflict');
assert.ok(displayViewModel(overlapDay, '09:10').rows.every((row) => row.emphasis === 'none'));

console.log('M1 schedule PASS: fixed repetition/parity/exceptions, half-open boundaries, source-equivalent display, stale coverage and overlap warning.');
