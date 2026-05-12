document.addEventListener('input', e => {
  const form = e.target.closest('[data-live-preview]');
  if (!form) return;
  const root = document.documentElement;
  ['logoPosX','logoPosY','logoZoom','bannerPosX','bannerPosY'].forEach(name=>{
    const el = form.querySelector(`[name="${name}"]`);
    if(!el) return;
    if(name==='logoZoom') root.style.setProperty('--logoZoom', el.value);
    if(name==='logoPosX') root.style.setProperty('--logoX', el.value+'%');
    if(name==='logoPosY') root.style.setProperty('--logoY', el.value+'%');
    if(name==='bannerPosX') root.style.setProperty('--bannerX', el.value+'%');
    if(name==='bannerPosY') root.style.setProperty('--bannerY', el.value+'%');
  });
});
