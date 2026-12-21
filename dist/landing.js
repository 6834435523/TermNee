(() => {
  const { gradeTotals, forecast } = window.PlannerMath;
  const actual = { credits: 36, points: 118 };
  const otherCourses = [{ grade: 'B+', credits: 3 }, { grade: 'A', credits: 3 }];
  const sample = document.querySelector('.sample-grade');
  const projected = document.querySelector('#sample-projected');
  const required = document.querySelector('#sample-required');
  const fill = document.querySelector('#sample-gpa-fill');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function updateForecast(grade, animate = false) {
    const hypothetical = gradeTotals([...otherCourses, { grade, credits: 4 }]);
    const result = forecast(actual, hypothetical, 90, 3.6);
    projected.textContent = result.projected.toFixed(2);
    required.textContent = (Math.ceil(result.needed * 100 - 1e-8) / 100).toFixed(2);
    fill.style.setProperty('--gpa-percent', `${result.projected / 4 * 100}%`);
    if (animate && !reducedMotion.matches) {
      projected.animate?.([{ transform: 'translateY(3px)', opacity: 0.45 }, { transform: 'none', opacity: 1 }], {
        duration: 220,
        easing: 'ease-out',
      });
    }
  }

  sample.addEventListener('change', event => updateForecast(event.target.value, true));
  updateForecast(sample.querySelector('input:checked').value);

  document.querySelectorAll('[data-show-demo]').forEach(link => link.addEventListener('click', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const tab = document.getElementById(`sample-${link.dataset.showDemo}`);
    if (!tab) return;
    tab.checked = true;
    tab.focus({ preventScroll: true });
  }));

  if (!reducedMotion.matches && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('has-entered');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.08 });
    document.querySelectorAll('.feature-grid, .faq').forEach(section => observer.observe(section));
  }
})();
