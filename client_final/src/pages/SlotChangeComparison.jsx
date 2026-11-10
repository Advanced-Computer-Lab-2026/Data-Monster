import React from 'react';

const slotLabel = (slot) => `${slot.groupNumber} · ${slot.day} ${slot.startTime}–${slot.endTime}${slot.room ? ` · ${slot.room}` : ''}`;

export default function SlotChangeComparison({ comparison, selectable = false, selectedSlotId = '', onSelect }) {
  if (!comparison) return null;
  const renderClashes = (clashes) => clashes?.length > 0 && <ul className="slot-compare-clashes">{clashes.map((clash, index) => <li key={`${clash.courseCode}-${index}`}>Clashes with {clash.courseCode}{clash.courseName ? ` · ${clash.courseName}` : ''}, {clash.day} {clash.startTime}–{clash.endTime}</li>)}</ul>;

  return <section className="slot-comparison" aria-label="Current slot and alternatives">
    <div className="slot-comparison-heading"><div><h4>Compare slots</h4><p>Review seat availability and timetable conflicts before deciding.</p></div><span>{comparison.term?.name || 'Current term'}</span></div>
    <div className="slot-comparison-current"><div><span className="slot-compare-label">CURRENT SLOT</span><strong>{comparison.currentSlot ? slotLabel(comparison.currentSlot) : 'Current slot unavailable'}</strong></div>{comparison.currentSlot && <span className="slot-compare-seats">{comparison.currentSlot.remainingSeats} seats left</span>}</div>
    <div className="slot-comparison-options">
      {comparison.alternatives?.map((slot) => {
        const selectableSlot = selectable && slot.available;
        return <label key={slot.id} className={`slot-compare-option ${slot.available ? 'is-available' : 'is-blocked'} ${selectedSlotId === String(slot.id) ? 'is-selected' : ''} ${selectable ? 'is-selectable' : ''}`}>
          {selectable && <input type="radio" name="replacementSlot" value={slot.id} checked={selectedSlotId === String(slot.id)} disabled={!selectableSlot} onChange={() => onSelect?.(String(slot.id))} />}
          <span className="slot-compare-option-content"><span className="slot-compare-option-top"><strong>{slotLabel(slot)}</strong><span className={slot.remainingSeats > 0 ? 'slot-compare-seats' : 'slot-compare-full'}>{slot.remainingSeats > 0 ? `${slot.remainingSeats} seats left` : 'Full'}</span></span>
            {slot.clashes?.length ? renderClashes(slot.clashes) : <small className="slot-compare-clear">No timetable clash</small>}
          </span>
          {!selectable && <span className={`slot-compare-availability ${slot.available ? 'clear' : ''}`}>{slot.available ? 'Available' : slot.remainingSeats === 0 ? 'Full' : 'Clash'}</span>}
        </label>;
      })}
      {!comparison.alternatives?.length && <div className="slot-comparison-empty">No other published slots are available for this component.</div>}
    </div>
    {selectable && <p className="slot-comparison-hint">You can select an available alternative. Full slots and timetable clashes are disabled.</p>}
  </section>;
}
