(() => {
  'use strict';

  // Exact Term Nee web timetable tones from dist/style.css (.agenda-event, .tone-1..7)
  const PALETTE = [
    { bg: '#eff2fc', border: '#dbe2f5', dot: '#687fbd', text: '#31487d' },
    { bg: '#e8f4f0', border: '#d2ece4', dot: '#5d9b8c', text: '#264c43' },
    { bg: '#fcf1e4', border: '#f3e1cc', dot: '#c98a48', text: '#664927' },
    { bg: '#f1eefa', border: '#e7def7', dot: '#9d80bf', text: '#584373' },
    { bg: '#faedf1', border: '#f3dfe8', dot: '#c77897', text: '#754658' },
    { bg: '#edf1e4', border: '#e1e7d3', dot: '#879f5a', text: '#46532f' },
    { bg: '#e6f3f9', border: '#d4e9f1', dot: '#639bb2', text: '#2f5264' },
    { bg: '#f1efee', border: '#e9e1dc', dot: '#9a8476', text: '#504741' },
  ];

  const DAYS_TH = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
  const DAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const SHORT_TH = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];

  const tr = (th, en) => (document.documentElement.lang === 'en' ? en : th);
  const toMin = t => {
    const [h, m] = String(t || '00:00').split(':').map(Number);
    return h * 60 + m;
  };

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function truncate(ctx, text, maxWidth) {
    let s = String(text || '').replace(/[\s·]+$/, '');
    if (ctx.measureText(s).width <= maxWidth) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxWidth) {
      s = s.slice(0, -1);
    }
    return s.replace(/[\s·–,-]+$/, '') + '…';
  }

  function wrapLines(ctx, text, maxWidth, maxLines = 2) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        if (current) lines.push(current);
        current = word;
        if (lines.length === maxLines) break;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
      lines[maxLines - 1] = truncate(ctx, lines[maxLines - 1], maxWidth);
    }
    return lines.map(line => line.replace(/[\s·]+$/, ''));
  }

  function drawBrandMark(ctx, x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    const s = size / 32;
    ctx.scale(s, s);
    ctx.strokeStyle = '#17223a';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(4, 10);
    ctx.lineTo(16, 10);
    ctx.moveTo(10, 5);
    ctx.lineTo(10, 19);
    ctx.quadraticCurveTo(10, 24, 15, 24);
    ctx.lineTo(18, 24);
    ctx.lineTo(18, 12);
    ctx.moveTo(18, 18);
    ctx.arc(23, 18, 5, Math.PI, 0, false);
    ctx.lineTo(28, 24);
    ctx.stroke();
    ctx.restore();
  }

  function drawEventBlock(ctx, bx, by, bw, bh, e, opts, fontFamily, isPortrait) {
    // Web style: rounded rect + 1px border + solid left accent border (var(--block-dot))
    const r = isPortrait ? 9 : 7;
    ctx.save();
    roundRect(ctx, bx, by, bw, bh, r);
    ctx.fillStyle = e.palette.bg;
    ctx.fill();
    ctx.clip();

    // Exact 3px left accent strip matching CSS border-left
    ctx.fillStyle = e.palette.dot;
    ctx.fillRect(bx, by, isPortrait ? 4 : 3.5, bh);

    // Subtle crisp border on top/right/bottom
    ctx.strokeStyle = e.palette.border;
    ctx.lineWidth = 1.25;
    roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, r);
    ctx.stroke();

    const padL = isPortrait ? 12 : 12;
    const padR = isPortrait ? 8 : 10;
    const innerW = Math.max(10, bw - padL - padR);
    ctx.fillStyle = e.palette.text;
    ctx.textAlign = 'left';

    const titleSize = isPortrait ? (bw < 130 ? 15 : 17) : (bw < 120 ? 13 : 15);
    const metaSize = isPortrait ? 13 : 13;
    const lineH = titleSize + 4;
    const metaH = metaSize + 4;

    // Build exact lines matching web timetable: Title, Time, optional Sec/Location
    ctx.font = `700 ${titleSize}px ${fontFamily}`;
    const maxTitleLines = bh >= (isPortrait ? 82 : 76) && bw < (isPortrait ? 190 : 210) ? 2 : 1;
    const titleLines = wrapLines(ctx, e.course.name, innerW, maxTitleLines);

    const timeText = `${e.start}–${e.end}`;
    const detailText = opts.showDetails
      ? [e.course.section ? `Sec ${e.course.section}` : '', e.location || ''].filter(Boolean).join(' · ')
      : '';

    const showTime = bh >= (isPortrait ? 44 : 42);
    const showDetail = !!detailText && bh >= (titleLines.length * lineH + metaH * 2 + 10);

    const totalH = titleLines.length * lineH + (showTime ? metaH : 0) + (showDetail ? metaH : 0);
    let ty = by + (bh - totalH) / 2 + titleSize;

    ctx.font = `700 ${titleSize}px ${fontFamily}`;
    for (const line of titleLines) {
      ctx.fillText(line, bx + padL, ty);
      ty += lineH;
    }

    if (showTime) {
      ctx.font = `500 ${metaSize}px ${fontFamily}`;
      ctx.globalAlpha = 0.88;
      ctx.fillText(truncate(ctx, timeText, innerW), bx + padL, ty - 2);
      ty += metaH;
    }

    if (showDetail) {
      ctx.font = `500 ${metaSize - 1}px ${fontFamily}`;
      ctx.globalAlpha = 0.78;
      ctx.fillText(truncate(ctx, detailText, innerW), bx + padL, ty - 2);
    }

    ctx.restore();
  }

  function renderScheduleCanvas(canvas, items, meta, opts) {
    const isPortrait = opts.format === 'portrait';
    const scale = 2; // 2x Retina: 3200x1800 landscape / 2160x3840 portrait
    const w = isPortrait ? 1080 : 1600;
    const h = isPortrait ? 1920 : 900;
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const en = document.documentElement.lang === 'en';
    const fontFamily = 'Anuphan, system-ui, -apple-system, sans-serif';

    // Exact app page background (#f6f8fb)
    ctx.fillStyle = '#f6f8fb';
    ctx.fillRect(0, 0, w, h);

    const padX = isPortrait ? 52 : 56;
    const topY = isPortrait ? 78 : 42;

    // Outer white schedule-card matching Term Nee website
    const outerX = padX;
    const outerY = topY;
    const outerW = w - padX * 2;
    const outerH = h - topY - (isPortrait ? 72 : 42);

    ctx.save();
    ctx.shadowColor = 'rgba(23, 34, 58, 0.05)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 6;
    roundRect(ctx, outerX, outerY, outerW, outerH, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    roundRect(ctx, outerX, outerY, outerW, outerH, 22);
    ctx.strokeStyle = '#dde4ef';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Card header (matches .schedule-card heading on web)
    const innerPad = isPortrait ? 38 : 40;
    const headerY = outerY + (isPortrait ? 44 : 30);

    ctx.fillStyle = '#17223a';
    ctx.font = `700 ${isPortrait ? 38 : 28}px ${fontFamily}`;
    ctx.textAlign = 'left';
    ctx.fillText(meta.title, outerX + innerPad, headerY + (isPortrait ? 30 : 22));

    ctx.fillStyle = '#52607a';
    ctx.font = `500 ${isPortrait ? 22 : 16}px ${fontFamily}`;
    ctx.fillText(meta.subtitle, outerX + innerPad, headerY + (isPortrait ? 64 : 46));

    // Brand mark + "Term Nee" cleanly on top-right of card
    const brandW = isPortrait ? 185 : 148;
    const brandX = outerX + outerW - innerPad - brandW;
    const brandY = headerY + (isPortrait ? 2 : 0);
    drawBrandMark(ctx, brandX, brandY, isPortrait ? 34 : 28);
    ctx.fillStyle = '#17223a';
    ctx.font = `700 ${isPortrait ? 26 : 21}px ${fontFamily}`;
    ctx.fillText('Term Nee', brandX + (isPortrait ? 44 : 36), brandY + (isPortrait ? 26 : 21));

    // Collect entries
    const entries = items.flatMap((course, idx) =>
      (course.sessions || []).map(s => ({ ...s, course, palette: PALETTE[idx % PALETTE.length] }))
    );
    const hasWeekend = entries.some(e => e.day >= 5);
    const dayCount = hasWeekend ? 7 : 5;
    const dayNames = en ? DAYS_EN : (isPortrait ? SHORT_TH : DAYS_TH);

    const startHour = Math.min(8, ...entries.map(e => Math.floor(toMin(e.start) / 60)));
    const endHour = Math.max(18, ...entries.map(e => Math.ceil(toMin(e.end) / 60)));
    const hours = Math.max(1, endHour - startHour);

    // Exact .agenda-scroll container inside the white card
    const gridCardX = outerX + innerPad;
    const gridCardY = headerY + (isPortrait ? 92 : 68);
    const gridCardW = outerW - innerPad * 2;
    const footerH = isPortrait ? 58 : 40;
    const gridCardH = outerY + outerH - gridCardY - footerH;

    ctx.save();
    roundRect(ctx, gridCardX, gridCardY, gridCardW, gridCardH, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();

    if (isPortrait) {
      // Portrait 9:16 wallpaper: Days as columns, Hours as rows — same exact #fbfafb & #efeced web palette
      const axisW = 90;
      const headH = 60;
      const gx = gridCardX + axisW;
      const gy = gridCardY + headH;
      const gw = gridCardW - axisW;
      const gh = gridCardH - headH;
      const colW = gw / dayCount;
      const rowH = gh / hours;

      // Header bar & time axis background (#fbfafb)
      ctx.fillStyle = '#fbfafb';
      ctx.fillRect(gridCardX, gridCardY, gridCardW, headH);
      ctx.fillRect(gridCardX, gy, axisW, gh);

      // Day headers
      ctx.font = `650 22px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#52607a';
      for (let d = 0; d < dayCount; d++) {
        ctx.fillText(dayNames[d], gx + d * colW + colW / 2, gridCardY + 38);
      }

      // Vertical dividers (#efeced)
      ctx.strokeStyle = '#efeced';
      ctx.lineWidth = 1.25;
      for (let d = 0; d <= dayCount; d++) {
        const x = gx + d * colW;
        ctx.beginPath(); ctx.moveTo(x, gridCardY); ctx.lineTo(x, gy + gh); ctx.stroke();
      }

      // Horizontal hour dividers & time labels
      ctx.textAlign = 'right';
      ctx.font = `600 18px ${fontFamily}`;
      for (let i = 0; i <= hours; i++) {
        const y = gy + i * rowH;
        ctx.beginPath(); ctx.moveTo(gridCardX, y); ctx.lineTo(gridCardX + gridCardW, y); ctx.stroke();
        if (i < hours) {
          ctx.fillStyle = '#52607a';
          ctx.fillText(`${String(startHour + i).padStart(2, '0')}:00`, gx - 14, y + 26);
        }
      }

      for (const e of entries) {
        if (e.day >= dayCount) continue;
        const sMin = toMin(e.start) - startHour * 60;
        const eMin = toMin(e.end) - startHour * 60;
        const bx = gx + e.day * colW + 4;
        const by = gy + (sMin / 60) * rowH + 4;
        const bw = colW - 8;
        const bh = Math.max(30, ((eMin - sMin) / 60) * rowH - 8);
        drawEventBlock(ctx, bx, by, bw, bh, e, opts, fontFamily, true);
      }
    } else {
      // Landscape 16:9: 1:1 mirror of Term Nee web .agenda timetable
      const axisW = 136;
      const headH = 54;
      const gx = gridCardX + axisW;
      const gy = gridCardY + headH;
      const gw = gridCardW - axisW;
      const gh = gridCardH - headH;
      const colW = gw / hours;
      const rowH = gh / dayCount;

      // Exact #fbfafb header and left day column
      ctx.fillStyle = '#fbfafb';
      ctx.fillRect(gridCardX, gridCardY, gridCardW, headH);
      ctx.fillRect(gridCardX, gy, axisW, gh);

      // Corner label ("วัน / เวลา" / "Day / Time")
      ctx.fillStyle = '#52607a';
      ctx.font = `650 16px ${fontFamily}`;
      ctx.textAlign = 'left';
      ctx.fillText(tr('วัน / เวลา', 'Day / Time'), gridCardX + 18, gridCardY + 33);

      // Vertical hour lines & labels (#efeced)
      ctx.strokeStyle = '#efeced';
      ctx.lineWidth = 1.25;
      for (let i = 0; i <= hours; i++) {
        const x = gx + i * colW;
        ctx.beginPath(); ctx.moveTo(x, gridCardY); ctx.lineTo(x, gy + gh); ctx.stroke();
        if (i < hours) {
          ctx.fillStyle = '#52607a';
          ctx.font = `500 15px ${fontFamily}`;
          ctx.fillText(`${String(startHour + i).padStart(2, '0')}:00`, x + 10, gridCardY + 33);
        }
      }

      // Horizontal day lines & labels (#efeced)
      for (let d = 0; d <= dayCount; d++) {
        const y = gy + d * rowH;
        ctx.beginPath(); ctx.moveTo(gridCardX, y); ctx.lineTo(gridCardX + gridCardW, y); ctx.stroke();
        if (d < dayCount) {
          ctx.fillStyle = '#17223a';
          ctx.font = `650 18px ${fontFamily}`;
          ctx.fillText(dayNames[d], gridCardX + 18, y + rowH / 2 + 6);
        }
      }

      // Draw event blocks matching .agenda-event exactly
      for (const e of entries) {
        if (e.day >= dayCount) continue;
        const sMin = toMin(e.start) - startHour * 60;
        const eMin = toMin(e.end) - startHour * 60;
        const bx = gx + (sMin / 60) * colW + 3;
        const by = gy + e.day * rowH + 8;
        const bw = Math.max(48, ((eMin - sMin) / 60) * colW - 6);
        const bh = rowH - 16;
        drawEventBlock(ctx, bx, by, bw, bh, e, opts, fontFamily, false);
      }
    }

    ctx.restore();

    // Outer border of .agenda-scroll
    roundRect(ctx, gridCardX, gridCardY, gridCardW, gridCardH, 16);
    ctx.strokeStyle = '#dde4ef';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Footer inside card
    const footY = outerY + outerH - (isPortrait ? 24 : 15);
    ctx.fillStyle = '#6c7b95';
    ctx.font = `500 ${isPortrait ? 18 : 14}px ${fontFamily}`;
    ctx.textAlign = 'left';
    ctx.fillText(tr(`ทั้งหมด ${items.length} วิชา`, `${items.length} courses`), outerX + innerPad, footY);
    ctx.textAlign = 'right';
    ctx.fillText('termnee.cu-planner.workers.dev', outerX + outerW - innerPad, footY);
  }

  function open({ dialog, openDialog, items, title, subtitle }) {
    const timed = items.filter(c => c.sessions?.length);
    if (!timed.length) {
      openDialog(tr('บันทึกรูปตารางเรียน', 'Save timetable image'),
        `<p class="helper">${tr('ยังไม่มีคาบเรียนที่มีเวลาในเทอมนี้ ลองค้นเวลาเรียนและเวลาสอบก่อนนะครับ', 'No timed classes in this term yet. Fetch class times first.')}</p>`);
      return;
    }

    openDialog(tr('บันทึกรูปตารางเรียน', 'Save timetable image'), `<div id="schedule-image-panel" class="stack study-panel" data-verbatim>
      <div class="row wrap" style="gap:.5rem">
        <button type="button" class="button small" data-img-format="landscape" aria-pressed="true">${tr('แนวนอน · แชร์เพื่อน', 'Landscape · Share')}</button>
        <button type="button" class="button small secondary" data-img-format="portrait" aria-pressed="false">${tr('แนวตั้ง 9:16 · Wallpaper', 'Portrait 9:16 · Wallpaper')}</button>
      </div>
      <label class="study-check"><input type="checkbox" name="show-details" checked> ${tr('แสดงรหัสวิชา เซกชัน และชื่อห้อง', 'Show course code, section and room')}</label>
      <div style="border:1px solid var(--line);border-radius:.85rem;overflow:hidden;background:#f6f8fb;display:grid;place-items:center;padding:.5rem">
        <canvas id="schedule-canvas" style="width:100%;max-height:22rem;height:auto;object-fit:contain;border-radius:.5rem"></canvas>
      </div>
      <div class="actions">
        <button type="button" class="button" id="download-schedule-png">${tr('บันทึกรูป PNG', 'Download PNG')}</button>
      </div>
    </div>`);

    const panel = dialog.querySelector('#schedule-image-panel');
    const canvas = panel.querySelector('#schedule-canvas');
    const detailBox = panel.querySelector('[name="show-details"]');
    const formatButtons = panel.querySelectorAll('[data-img-format]');
    const downloadBtn = panel.querySelector('#download-schedule-png');
    let format = 'landscape';

    const draw = () => {
      formatButtons.forEach(btn => {
        const active = btn.dataset.imgFormat === format;
        btn.classList.toggle('secondary', !active);
        btn.setAttribute('aria-pressed', String(active));
      });
      renderScheduleCanvas(canvas, items, { title, subtitle }, { format, showDetails: detailBox.checked });
    };

    formatButtons.forEach(btn => {
      btn.onclick = () => {
        format = btn.dataset.imgFormat;
        draw();
      };
    });
    detailBox.onchange = draw;

    downloadBtn.onclick = () => {
      canvas.toBlob(blob => {
        if (!blob) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `term-nee-schedule-${format}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }, 'image/png');
    };

    draw();
  }

  window.TermNeeScheduleImage = { open };
})();
