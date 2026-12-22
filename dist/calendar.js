(() => {
  'use strict';
  const day = 86400000;
  const valid = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
  function validRange(from,to) {
    return valid(from) && valid(to) && from <= to && Date.parse(to) - Date.parse(from) <= 366*day;
  }
  function utc(ms) {
    return new Date(ms).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
  }
  const at = (date,time) => Date.parse(date+'T'+time+':00+07:00');
  const clean = value => String(value).replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[;,]/g,'\\$&');
  function fold(line) {
    let part = '', size = 0;
    for (const char of line) {
      const cp = char.codePointAt(0);
      const bytes = cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
      if (size + bytes > 75) { part += '\r\n '; size = 1; }
      part += char;
      size += bytes;
    }
    return part;
  }

  // Weekly meetings have no calendar dates in the plan. Use only the chosen teaching window.
  // Exam dates are explicit and can fall outside that window.
  function calendar(items, {from,to,classes,exams,term}, revision = 0, now = Date.now()) {
    if (classes && !validRange(from,to)) throw new Error('Invalid teaching dates');
    const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Term Nee//Study Calendar//EN','CALSCALE:GREGORIAN','X-WR-CALNAME:Term Nee'];
    let count = 0;
    for (const c of items) {
      if (!c.code || c.term !== term || c.grade === 'W') continue;
      function add(slot, index, weekly) {
        let date = slot.date;
        if (weekly) {
          const first = Date.parse(from);
          const gap = (slot.day + 8 - new Date(first).getUTCDay()) % 7;
          date = new Date(first + gap*day).toISOString().slice(0,10);
          if (date > to) return;
        }
        const type = weekly ? '' : slot.kind === 'midterm' ? 'Midterm · ' : slot.kind === 'final' ? 'Final · ' : 'Exam · ';
        const section = c.section ? ' · Sec '+c.section : '';
        lines.push('BEGIN:VEVENT','UID:'+term+'-'+c.id+'-'+(weekly?'class':'exam')+'-'+index+'@termnee',
          'DTSTAMP:'+utc(now),'SEQUENCE:'+revision,'DTSTART:'+utc(at(date,slot.start)),'DTEND:'+utc(at(date,slot.end)),
          'SUMMARY:'+clean(type+c.code+' '+c.name+section));
        if (weekly) lines.push('RRULE:FREQ=WEEKLY;UNTIL='+utc(at(to,'23:59')));
        if (slot.location) lines.push('LOCATION:'+clean(slot.location));
        lines.push('END:VEVENT');
        count++;
      }
      if (classes) c.sessions?.forEach((m,i) => add(m,i,true));
      if (exams) c.exams?.forEach((e,i) => add(e,i,false));
      if (count > 1500) throw new Error('Too many events');
    }
    lines.push('END:VCALENDAR');
    return {text:lines.map(fold).join('\r\n')+'\r\n', count};
  }
  const api = {validRange,calendar};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.TermNeeCalendar = api;
})();
