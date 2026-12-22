(() => {
  'use strict';

  const PALETTE = [
    { bg: '#eef3ff', border: '#c7d6fa', dot: '#3153c6', text: '#1d3272' },
    { bg: '#e9f7f2', border: '#b8e5d6', dot: '#0e7a5d', text: '#0c4f3d' },
    { bg: '#fdf0f5', border: '#f4c6d8', dot: '#b8326a', text: '#6e1d40' },
    { bg: '#fff5e6', border: '#f5d8a8', dot: '#b26b00', text: '#693f00' },
    { bg: '#f2efff', border: '#d5cafb', dot: '#6143c2', text: '#382278' },
    { bg: '#eaf6fc', border: '#b8ddf0', dot: '#136d94', text: '#0c445d' },
    { bg: '#f4f7ea', border: '#d4e2a8', dot: '#57731a', text: '#34450d' },
    { bg: '#fcefeb', border: '#f1c9bc', dot: '#a8472a', text: '#662815' },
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
    if (lines.length === maxLines) {
      let last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last).width > maxWidth) {
        last = last.slice(0, -1);
      }
      if (last !== lines[maxLines - 1]) last = last.replace(/[\s·–,-]+$/, '') + '…';
      lines[maxLines - 1] = last;
    }
    return lines.map(line => line.replace(/[\s·]+$/, ''));
  }

  function drawBackground(ctx, w, h) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#f8fafd');
    grad.addColorStop(0.55, '#ffffff');
    grad.addColorStop(1, '#f0f5fc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle Term Nee grid
    ctx.save();
    ctx.strokeStyle = 'rgba(41, 75, 163, 0.045)';
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = step; x < w; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = step; y < h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.restore();

    // Soft pastel corner glows
    const g1 = ctx.createRadialGradient(w * 0.1, h * 0.08, 0, w * 0.1, h * 0.08, w * 0.45);
    g1.addColorStop(0, 'rgba(67, 108, 214, 0.10)');
    g1.addColorStop(1, 'rgba(67, 108, 214, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(w * 0.92, h * 0.92, 0, w * 0.92, h * 0.92, w * 0.4);
    g2.addColorStop(0, 'rgba(14, 122, 93, 0.07)');
    g2.addColorStop(1, 'rgba(14, 122, 93, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  }

  function drawBrandMark(ctx, x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    const scale = size / 32;
    ctx.scale(scale, scale);
    ctx.strokeStyle = '#1d3272';
    ctx.lineWidth = 2.9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    // Simplified Term Nee "tn" path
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

  function renderScheduleCanvas(canvas, items, meta, opts) {
    const isPortrait = opts.format === 'portrait';
    const scale = 2;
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

    drawBackground(ctx, w, h);

    const padX = isPortrait ? 64 : 64;
    const topY = isPortrait ? 96 : 48;

    // Header
    drawBrandMark(ctx, padX, topY + 2, isPortrait ? 42 : 34);
    ctx.fillStyle = '#17223a';
    ctx.font = `700 ${isPortrait ? 32 : 26}px ${fontFamily}`;
    ctx.fillText('Term Nee', padX + (isPortrait ? 56 : 46), topY + (isPortrait ? 34 : 28));

    ctx.fillStyle = '#17223a';
    ctx.font = `700 ${isPortrait ? 48 : 34}px ${fontFamily}`;
    const titleY = isPortrait ? topY + 108 : topY + 76;
    ctx.fillText(meta.title, padX, titleY);

    ctx.fillStyle = '#52607a';
    ctx.font = `500 ${isPortrait ? 24 : 18}px ${fontFamily}`;
    ctx.fillText(meta.subtitle, padX, titleY + (isPortrait ? 38 : 28));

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

    // Card frame for timetable
    const cardX = padX;
    const cardY = isPortrait ? titleY + 78 : titleY + 52;
    const cardW = w - padX * 2;
    const footerH = isPortrait ? 76 : 44;
    const cardH = h - cardY - footerH - (isPortrait ? 44 : 24);

    ctx.save();
    ctx.shadowColor = 'rgba(23, 34, 58, 0.06)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    roundRect(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    roundRect(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.strokeStyle = '#dde4ef';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (isPortrait) {
      // Portrait 9:16: Days as columns, Hours as rows (classic phone wallpaper!)
      const axisW = 86;
      const headH = 62;
      const gridX = cardX + axisW;
      const gridY = cardY + headH;
      const gridW = cardW - axisW - 18;
      const gridH = cardH - headH - 20;
      const colW = gridW / dayCount;
      const rowH = gridH / hours;

      // Day headers
      ctx.font = `700 22px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#33415c';
      for (let d = 0; d < dayCount; d++) {
        ctx.fillText(dayNames[d], gridX + d * colW + colW / 2, cardY + 40);
      }

      // Horizontal hour lines & labels
      ctx.textAlign = 'right';
      ctx.font = `600 18px ${fontFamily}`;
      for (let i = 0; i <= hours; i++) {
        const y = gridY + i * rowH;
        ctx.strokeStyle = i === 0 ? '#d2dceb' : '#edf1f8';
        ctx.lineWidth = i === 0 ? 1.5 : 1;
        ctx.beginPath(); ctx.moveTo(cardX + 12, y); ctx.lineTo(cardX + cardW - 12, y); ctx.stroke();
        if (i < hours) {
          ctx.fillStyle = '#6c7b95';
          ctx.fillText(`${String(startHour + i).padStart(2, '0')}:00`, gridX - 12, y + 22);
        }
      }

      // Vertical day dividers
      for (let d = 0; d <= dayCount; d++) {
        const x = gridX + d * colW;
        ctx.strokeStyle = '#edf1f8';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, gridY); ctx.lineTo(x, gridY + gridH); ctx.stroke();
      }

      // Event blocks
      ctx.textAlign = 'left';
      for (const e of entries) {
        if (e.day >= dayCount) continue;
        const sMin = toMin(e.start) - startHour * 60;
        const eMin = toMin(e.end) - startHour * 60;
        const bx = gridX + e.day * colW + 5;
        const by = gridY + (sMin / 60) * rowH + 3;
        const bw = colW - 10;
        const bh = Math.max(28, ((eMin - sMin) / 60) * rowH - 6);

        roundRect(ctx, bx, by, bw, bh, 12);
        ctx.fillStyle = e.palette.bg;
        ctx.fill();
        ctx.strokeStyle = e.palette.border;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Accent bar
        roundRect(ctx, bx + 1, by + 6, 4, Math.max(12, bh - 12), 2);
        ctx.fillStyle = e.palette.dot;
        ctx.fill();

        ctx.save();
        roundRect(ctx, bx, by, bw, bh, 12);
        ctx.clip();
        ctx.fillStyle = e.palette.text;
        ctx.font = `700 ${bw < 130 ? 15 : 17}px ${fontFamily}`;
        const label = opts.showDetails && e.course.code ? e.course.code : e.course.name;
        let ty = by + 23;
        for (const line of wrapLines(ctx, label, bw - 20, 2)) {
          ctx.fillText(line, bx + 12, ty);
          ty += 19;
        }
        if (opts.showDetails && bh >= 58) {
          ctx.fillStyle = e.palette.text;
          ctx.globalAlpha = 0.85;
          ctx.font = `500 13px ${fontFamily}`;
          const nameLines = wrapLines(ctx, e.course.name, bw - 20, Math.min(3, Math.floor((bh - ty + by - 22) / 16)));
          for (const line of nameLines) {
            if (ty + 14 > by + bh - 18) break;
            ctx.fillText(line, bx + 12, ty);
            ty += 16;
          }
          ctx.globalAlpha = 1;
        }
        if (bh >= 44) {
          ctx.fillStyle = e.palette.text;
          ctx.globalAlpha = 0.78;
          ctx.font = `600 13px ${fontFamily}`;
          ctx.fillText(`${e.start}–${e.end}`, bx + 12, Math.min(by + bh - 10, ty + 2));
          ctx.globalAlpha = 1;
        }
        if (opts.showDetails && e.location && bh >= 90) {
          ctx.fillStyle = e.palette.text;
          ctx.globalAlpha = 0.72;
          ctx.font = `500 12px ${fontFamily}`;
          const loc = wrapLines(ctx, e.location, bw - 20, 1)[0] || '';
          ctx.fillText(loc, bx + 12, by + bh - 10);
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }
    } else {
      // Landscape 16:9: Days as rows, Hours as columns (matches Term Nee desktop agenda!)
      const axisW = 132;
      const headH = 54;
      const gridX = cardX + axisW;
      const gridY = cardY + headH;
      const gridW = cardW - axisW - 20;
      const gridH = cardH - headH - 16;
      const colW = gridW / hours;
      const rowH = gridH / dayCount;

      // Hour headers
      ctx.font = `600 16px ${fontFamily}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#6c7b95';
      for (let i = 0; i <= hours; i++) {
        const x = gridX + i * colW;
        ctx.strokeStyle = i === 0 ? '#d2dceb' : '#edf1f8';
        ctx.lineWidth = i === 0 ? 1.5 : 1;
        ctx.beginPath(); ctx.moveTo(x, cardY + 14); ctx.lineTo(x, gridY + gridH); ctx.stroke();
        if (i < hours) {
          ctx.fillText(`${String(startHour + i).padStart(2, '0')}:00`, x + 8, cardY + 34);
        }
      }

      // Day rows
      for (let d = 0; d < dayCount; d++) {
        const y = gridY + d * rowH;
        ctx.strokeStyle = d === 0 ? '#d2dceb' : '#edf1f8';
        ctx.lineWidth = d === 0 ? 1.5 : 1;
        ctx.beginPath(); ctx.moveTo(cardX + 16, y); ctx.lineTo(cardX + cardW - 16, y); ctx.stroke();
        ctx.fillStyle = '#24324d';
        ctx.font = `700 20px ${fontFamily}`;
        ctx.textAlign = 'left';
        ctx.fillText(dayNames[d], cardX + 24, y + rowH / 2 + 7);
      }

      // Event blocks
      for (const e of entries) {
        if (e.day >= dayCount) continue;
        const sMin = toMin(e.start) - startHour * 60;
        const eMin = toMin(e.end) - startHour * 60;
        const bx = gridX + (sMin / 60) * colW + 4;
        const by = gridY + e.day * rowH + 8;
        const bw = Math.max(46, ((eMin - sMin) / 60) * colW - 8);
        const bh = rowH - 16;

        roundRect(ctx, bx, by, bw, bh, 12);
        ctx.fillStyle = e.palette.bg;
        ctx.fill();
        ctx.strokeStyle = e.palette.border;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        roundRect(ctx, bx + 1, by + 8, 4, Math.max(12, bh - 16), 2);
        ctx.fillStyle = e.palette.dot;
        ctx.fill();

        ctx.save();
        roundRect(ctx, bx, by, bw, bh, 12);
        ctx.clip();
        ctx.fillStyle = e.palette.text;
        ctx.font = `700 ${bw < 130 ? 14 : 16}px ${fontFamily}`;
        const lines = wrapLines(ctx, e.course.name, bw - 22, 2);
        let ty = by + 26;
        for (const line of lines) {
          ctx.fillText(line, bx + 13, ty);
          ty += 19;
        }
        ctx.globalAlpha = 0.82;
        ctx.font = `600 13px ${fontFamily}`;
        const sub = [
          `${e.start}–${e.end}`,
          opts.showDetails && e.course.section ? `Sec ${e.course.section}` : '',
          opts.showDetails && e.location ? e.location : '',
        ].filter(Boolean).join(' · ');
        if (ty + 10 <= by + bh - 8) {
          ctx.fillText(wrapLines(ctx, sub, bw - 22, 1)[0] || '', bx + 13, ty + 2);
        }
        ctx.globalAlpha = 1;
        ctx.restore();
      }
    }

    // Empty state message
    if (!entries.length) {
      ctx.fillStyle = '#6c7b95';
      ctx.font = `600 ${isPortrait ? 28 : 24}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(tr('ยังไม่มีคาบเรียนในเทอมนี้', 'No scheduled classes in this term'), w / 2, cardY + cardH / 2);
    }

    // Footer watermark
    ctx.textAlign = 'right';
    ctx.fillStyle = '#73829e';
    ctx.font = `500 ${isPortrait ? 20 : 15}px ${fontFamily}`;
    ctx.fillText('termnee.cu-planner.workers.dev', w - padX, h - (isPortrait ? 46 : 24));
    ctx.textAlign = 'left';
    ctx.fillText(tr(`ทั้งหมด ${items.length} วิชา`, `${items.length} courses`), padX, h - (isPortrait ? 46 : 24));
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
      <div style="border:1px solid var(--line);border-radius:.85rem;overflow:hidden;background:#f8fafd;display:grid;place-items:center;padding:.5rem">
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
