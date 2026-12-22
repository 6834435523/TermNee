(() => {
  'use strict';

  // Vibrant pastel palette matching the beloved original Term Nee design
  const PALETTE = [
    { bg: '#eef3ff', border: '#cbd9fa', dot: '#3b67d6', text: '#1d3c85' },
    { bg: '#e8f6f0', border: '#b8e3d1', dot: '#1c8f68', text: '#12543d' },
    { bg: '#fff4e6', border: '#f4d3a8', dot: '#c97b1e', text: '#73420a' },
    { bg: '#f3effd', border: '#d6cbf7', dot: '#6f4cc4', text: '#3c2475' },
    { bg: '#fdf0f3', border: '#f1c6d2', dot: '#c73a63', text: '#751d38' },
    { bg: '#f0f5e6', border: '#cde0ad', dot: '#5f8a28', text: '#334d12' },
    { bg: '#e8f4fa', border: '#b9dff0', dot: '#2382ad', text: '#124a63' },
    { bg: '#f4f1ef', border: '#dad1cb', dot: '#7d6658', text: '#42352d' },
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
    if (!words.length) return [];
    const full = words.join(' ');
    if (ctx.measureText(full).width <= maxWidth || maxLines === 1) {
      return [truncate(ctx, full, maxWidth)];
    }

    // Standard greedy wrap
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

    // Avoid ugly orphan like "Linear Algebra / I" by balancing the 2-line split
    if (maxLines === 2 && lines.length === 2 && lines[1].length <= 3 && words.length >= 3) {
      for (let split = words.length - 2; split >= 1; split--) {
        const l1 = words.slice(0, split).join(' ');
        const l2 = words.slice(split).join(' ');
        if (ctx.measureText(l1).width <= maxWidth && ctx.measureText(l2).width <= maxWidth) {
          return [l1, l2];
        }
      }
    }

    if (lines.length === maxLines && full !== lines.join(' ')) {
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
    const r = isPortrait ? 12 : 10;
    const accentW = isPortrait ? 4.5 : 4;

    ctx.save();
    roundRect(ctx, bx, by, bw, bh, r);
    ctx.fillStyle = e.palette.bg;
    ctx.fill();
    ctx.clip();

    // Smooth curved left accent border matching CSS border-left on the website
    ctx.fillStyle = e.palette.dot;
    ctx.fillRect(bx, by, accentW, bh);

    // Subtle crisp border around the whole rounded block
    ctx.strokeStyle = e.palette.border;
    ctx.lineWidth = 1.5;
    roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, r);
    ctx.stroke();

    const padL = accentW + (isPortrait ? 10 : 12);
    const padR = isPortrait ? 8 : 10;
    const innerW = Math.max(10, bw - padL - padR);
    ctx.fillStyle = e.palette.text;
    ctx.textAlign = 'left';

    const titleSize = isPortrait ? (bw < 130 ? 15 : 17) : (bw < 125 ? 14 : 15.5);
    const metaSize = isPortrait ? 12.5 : 13;
    const lineH = titleSize + 4;
    const metaH = metaSize + 4;

    ctx.font = `700 ${titleSize}px ${fontFamily}`;
    const maxTitleLines = bw < (isPortrait ? 185 : 220) ? 2 : 1;
    const titleLines = wrapLines(ctx, e.course.name, innerW, maxTitleLines);

    const timeText = `${e.start}–${e.end}`;
    const detailText = opts.showDetails
      ? [e.course.section ? `Sec ${e.course.section}` : '', e.location || ''].filter(Boolean).join(' · ')
      : '';
    const fullMeta = [timeText, detailText].filter(Boolean).join(' · ');

    ctx.font = `500 ${metaSize}px ${fontFamily}`;
    const fullFits = ctx.measureText(fullMeta).width <= innerW;
    const metaLine = fullFits ? fullMeta : timeText;
    const extraRoom = !fullFits && opts.showDetails && e.location ? e.location : '';

    const showMeta = bh >= (titleLines.length * lineH + metaH + 8);
    const showRoomLine = showMeta && !!extraRoom && bh >= (titleLines.length * lineH + metaH * 2 + 8);

    const contentH = titleLines.length * lineH + (showMeta ? metaH : 0) + (showRoomLine ? metaH - 1 : 0);
    let ty = by + (bh - contentH) / 2 + titleSize - 1;

    ctx.font = `700 ${titleSize}px ${fontFamily}`;
    for (const line of titleLines) {
      ctx.fillText(line, bx + padL, ty);
      ty += lineH;
    }

    if (showMeta) {
      ctx.font = `500 ${metaSize}px ${fontFamily}`;
      ctx.globalAlpha = 0.88;
      ctx.fillText(truncate(ctx, metaLine, innerW), bx + padL, ty + 1);
      ty += metaH;
    }

    if (showRoomLine) {
      ctx.font = `500 ${metaSize - 0.5}px ${fontFamily}`;
      ctx.globalAlpha = 0.8;
      ctx.fillText(truncate(ctx, extraRoom, innerW), bx + padL, ty);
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

    // Soft pastel gradient backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, '#f4f7fd');
    bgGrad.addColorStop(0.52, '#edf2fc');
    bgGrad.addColorStop(1, '#f4f2fc');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle pastel glow accents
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

    // Subtle background grid lines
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

    // Balanced proportions: sleek like the website, fits 1-hour room lines comfortably, well-centered on canvas
    const padX = isPortrait ? 52 : 60;
    const headerH = isPortrait ? 156 : 116;
    const footerGap = isPortrait ? 44 : 38;
    const maxCardH = h - (isPortrait ? 160 : 120) - headerH - footerGap;
    const headH = isPortrait ? 58 : 52;
    const targetRowH = isPortrait
      ? Math.min(132, (maxCardH - headH) / hours)
      : Math.min(dayCount > 5 ? 78 : 102, (maxCardH - headH) / dayCount);
    const cardH = isPortrait
      ? Math.round(headH + hours * targetRowH)
      : Math.round(headH + dayCount * targetRowH);

    const totalBlockH = headerH + cardH + footerGap;
    const brandY = Math.max(isPortrait ? 72 : 44, Math.round((h - totalBlockH) / 2));

    // Header outside the card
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

    // Floating crisp white rounded card
    const cardX = padX;
    const cardY = brandY + headerH;
    const cardW = w - padX * 2;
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
      const axisW = 90;
      const gx = cardX + axisW;
      const gy = cardY + headH;
      const gw = cardW - axisW;
      const gh = cardH - headH;
      const colW = gw / dayCount;
      const rowH = gh / hours;

      // Day headers
      ctx.font = `650 22px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#52607a';
      for (let d = 0; d < dayCount; d++) {
        ctx.fillText(dayNames[d], gx + d * colW + colW / 2, cardY + 37);
      }

      // Vertical dividers
      ctx.strokeStyle = '#e6eaf2';
      ctx.lineWidth = 1.25;
      for (let d = 0; d <= dayCount; d++) {
        const x = gx + d * colW;
        ctx.beginPath(); ctx.moveTo(x, cardY); ctx.lineTo(x, gy + gh); ctx.stroke();
      }

      // Horizontal hour dividers & labels
      ctx.textAlign = 'right';
      ctx.font = `600 18px ${fontFamily}`;
      for (let i = 0; i <= hours; i++) {
        const y = gy + i * rowH;
        ctx.beginPath(); ctx.moveTo(cardX, y); ctx.lineTo(cardX + cardW, y); ctx.stroke();
        if (i < hours) {
          ctx.fillStyle = '#6b7a94';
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
        const bh = Math.max(36, ((eMin - sMin) / 60) * rowH - 8);
        drawEventBlock(ctx, bx, by, bw, bh, e, opts, fontFamily, true);
      }
    } else {
      const axisW = 128;
      const gx = cardX + axisW;
      const gy = cardY + headH;
      const gw = cardW - axisW;
      const gh = cardH - headH;
      const colW = gw / hours;
      const rowH = gh / dayCount;

      // Vertical hour lines & labels
      ctx.strokeStyle = '#e6eaf2';
      ctx.lineWidth = 1.25;
      for (let i = 0; i <= hours; i++) {
        const x = gx + i * colW;
        ctx.beginPath(); ctx.moveTo(x, cardY); ctx.lineTo(x, gy + gh); ctx.stroke();
        if (i < hours) {
          ctx.fillStyle = '#6b7a94';
          ctx.font = `500 15px ${fontFamily}`;
          ctx.textAlign = 'left';
          ctx.fillText(`${String(startHour + i).padStart(2, '0')}:00`, x + 12, cardY + 32);
        }
      }

      // Horizontal day lines & labels
      for (let d = 0; d <= dayCount; d++) {
        const y = gy + d * rowH;
        ctx.beginPath(); ctx.moveTo(cardX, y); ctx.lineTo(cardX + cardW, y); ctx.stroke();
        if (d < dayCount) {
          ctx.fillStyle = '#17223a';
          ctx.font = `650 18px ${fontFamily}`;
          ctx.textAlign = 'left';
          ctx.fillText(dayNames[d], cardX + 22, y + rowH / 2 + 6);
        }
      }

      // Event blocks
      for (const e of entries) {
        if (e.day >= dayCount) continue;
        const sMin = toMin(e.start) - startHour * 60;
        const eMin = toMin(e.end) - startHour * 60;
        const bx = gx + (sMin / 60) * colW + 4;
        const by = gy + e.day * rowH + 6;
        const bw = Math.max(52, ((eMin - sMin) / 60) * colW - 8);
        const bh = rowH - 12;
        drawEventBlock(ctx, bx, by, bw, bh, e, opts, fontFamily, false);
      }
    }

    ctx.restore();

    // Crisp outer border of floating card
    roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
    ctx.strokeStyle = '#dde4ef';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Footer right below the card
    const footY = cardY + cardH + (isPortrait ? 36 : 30);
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
