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

    // Pretty soft gradient backdrop (previous beloved wallpaper/share style)
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, '#f4f7fd');
    bgGrad.addColorStop(0.52, '#edf2fc');
    bgGrad.addColorStop(1, '#f4f2fc');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Soft pastel glow accents
    const glow1 = ctx.createRadialGradient(w * 0.14, h * 0.08, 0, w * 0.14, h * 0.08, Math.max(w, h) * 0.45);
    glow1.addColorStop(0, 'rgba(130, 165, 240, 0.16)');
    glow1.addColorStop(1, 'rgba(130, 165, 240, 0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, w, h);

    const glow2 = ctx.createRadialGradient(w * 0.88, h * 0.92, 0, w * 0.88, h * 0.92, Math.max(w, h) * 0.45);
    glow2.addColorStop(0, 'rgba(170, 145, 235, 0.14)');
    glow2.addColorStop(1, 'rgba(170, 145, 235, 0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, w, h);

    // Subtle aesthetic background grid lines
    const gridStep = isPortrait ? 48 : 44;
    ctx.strokeStyle = 'rgba(105, 128, 175, 0.065)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = gridStep; x < w; x += gridStep) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = gridStep; y < h; y += gridStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    const padX = isPortrait ? 52 : 60;
    const brandY = isPortrait ? 90 : 48;

    // Header outside the card (brand mark + Term Nee, title, subtitle)
    drawBrandMark(ctx, padX, brandY, isPortrait ? 36 : 30);
    ctx.fillStyle = '#17223a';
    ctx.textAlign = 'left';
    ctx.font = `700 ${isPortrait ? 28 : 23}px ${fontFamily}`;
    ctx.fillText('Term Nee', padX + (isPortrait ? 46 : 38), brandY + (isPortrait ? 28 : 23));

    ctx.fillStyle = '#17223a';
    ctx.font = `700 ${isPortrait ? 44 : 34}px ${fontFamily}`;
    ctx.fillText(meta.title, padX, brandY + (isPortrait ? 86 : 66));

    ctx.fillStyle = '#5f6f8a';
    ctx.font = `500 ${isPortrait ? 22 : 17}px ${fontFamily}`;
    ctx.fillText(meta.subtitle, padX, brandY + (isPortrait ? 122 : 93));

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

    // Floating white card containing the exact web .agenda timetable
    const cardX = padX;
    const cardY = brandY + (isPortrait ? 156 : 118);
    const cardW = w - padX * 2;
    const footerH = isPortrait ? 92 : 66;
    const cardH = h - cardY - footerH;
    const cardR = isPortrait ? 24 : 20;

    ctx.save();
    ctx.shadowColor = 'rgba(23, 34, 58, 0.08)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();

    if (isPortrait) {
      // Portrait 9:16 wallpaper: Days as columns, Hours as rows — exact web .agenda palette
      const axisW = 90;
      const headH = 62;
      const gx = cardX + axisW;
      const gy = cardY + headH;
      const gw = cardW - axisW;
      const gh = cardH - headH;
      const colW = gw / dayCount;
      const rowH = gh / hours;

      // Exact #fbfafb header bar & left time axis
      ctx.fillStyle = '#fbfafb';
      ctx.fillRect(cardX, cardY, cardW, headH);
      ctx.fillRect(cardX, gy, axisW, gh);

      // Day headers
      ctx.font = `650 22px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#52607a';
      for (let d = 0; d < dayCount; d++) {
        ctx.fillText(dayNames[d], gx + d * colW + colW / 2, cardY + 39);
      }

      // Vertical dividers (#efeced)
      ctx.strokeStyle = '#efeced';
      ctx.lineWidth = 1.25;
      for (let d = 0; d <= dayCount; d++) {
        const x = gx + d * colW;
        ctx.beginPath(); ctx.moveTo(x, cardY); ctx.lineTo(x, gy + gh); ctx.stroke();
      }

      // Horizontal hour dividers & time labels
      ctx.textAlign = 'right';
      ctx.font = `600 18px ${fontFamily}`;
      for (let i = 0; i <= hours; i++) {
        const y = gy + i * rowH;
        ctx.beginPath(); ctx.moveTo(cardX, y); ctx.lineTo(cardX + cardW, y); ctx.stroke();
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
      // Landscape 16:9: exact web .agenda grid inside the floating card
      const axisW = 142;
      const headH = 56;
      const gx = cardX + axisW;
      const gy = cardY + headH;
      const gw = cardW - axisW;
      const gh = cardH - headH;
      const colW = gw / hours;
      const rowH = gh / dayCount;

      // Exact #fbfafb header and left day column
      ctx.fillStyle = '#fbfafb';
      ctx.fillRect(cardX, cardY, cardW, headH);
      ctx.fillRect(cardX, gy, axisW, gh);

      // Corner label ("วัน / เวลา" / "Day / Time")
      ctx.fillStyle = '#52607a';
      ctx.font = `650 16px ${fontFamily}`;
      ctx.textAlign = 'left';
      ctx.fillText(tr('วัน / เวลา', 'Day / Time'), cardX + 20, cardY + 34);

      // Vertical hour lines & labels (#efeced)
      ctx.strokeStyle = '#efeced';
      ctx.lineWidth = 1.25;
      for (let i = 0; i <= hours; i++) {
        const x = gx + i * colW;
        ctx.beginPath(); ctx.moveTo(x, cardY); ctx.lineTo(x, gy + gh); ctx.stroke();
        if (i < hours) {
          ctx.fillStyle = '#52607a';
          ctx.font = `500 15px ${fontFamily}`;
          ctx.fillText(`${String(startHour + i).padStart(2, '0')}:00`, x + 10, cardY + 34);
        }
      }

      // Horizontal day lines & labels (#efeced)
      for (let d = 0; d <= dayCount; d++) {
        const y = gy + d * rowH;
        ctx.beginPath(); ctx.moveTo(cardX, y); ctx.lineTo(cardX + cardW, y); ctx.stroke();
        if (d < dayCount) {
          ctx.fillStyle = '#17223a';
          ctx.font = `650 18px ${fontFamily}`;
          ctx.fillText(dayNames[d], cardX + 20, y + rowH / 2 + 6);
        }
      }

      // Event blocks matching .agenda-event exactly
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

    // Crisp outer border of floating card
    roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
    ctx.strokeStyle = '#e0e6f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Footer outside the card
    const footY = h - (isPortrait ? 44 : 28);
    ctx.fillStyle = '#6b7a94';
    ctx.font = `500 ${isPortrait ? 20 : 15}px ${fontFamily}`;
    ctx.textAlign = 'left';
    ctx.fillText(tr(`ทั้งหมด ${items.length} วิชา`, `${items.length} courses`), padX, footY);
    ctx.textAlign = 'right';
    ctx.fillText('termnee.cu-planner.workers.dev', w - padX, footY);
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
