import './metallurgyOwnerGuide.css';

const factoryTypes = new Set([
  'fruit_factory', 'metallurgy_factory', 'wood_processing_factory', 'tool_assembly_factory',
  'textile_factory', 'car_factory', 'oil_refinery', 'construction_factory',
]);

// Reuse the existing cross-city property directory. History of sold factories
// is remembered on this device; no new database table or write is required.
export function isFirstFactory(ownedBusinesses, playerId, storage) {
  if (!playerId || !Array.isArray(ownedBusinesses)) return false;
  try { if ((storage ?? globalThis.localStorage)?.getItem(`mn:factory-purchased:${playerId}`)) return false; } catch {}
  return !ownedBusinesses.some(business => factoryTypes.has(business.businessType));
}

export function rememberFactoryPurchase(playerId, storage) {
  if (!playerId) return;
  try { (storage ?? globalThis.localStorage)?.setItem(`mn:factory-purchased:${playerId}`, '1'); } catch {}
}

const steps = [
  { tab:'management', target:'[data-metallurgy-tab="management"]', title:'Управление заводом', text:'Здесь вы управляете предприятием: пополняете кассу, закупаете сырьё и работаете с предложениями других бизнесов.' },
  { tab:'management', target:'.mn-metallurgy-owner', title:'Публичный ID предприятия', text:'Этот номер нужен поставщикам электричества, воды и газа. Подключите все три услуги: без них частный завод не сможет работать.' },
  { tab:'management', target:'.mn-metallurgy-money', title:'Баланс предприятия', text:'Пополните кассу со своего личного баланса. Из кассы оплачивается сырьё и работа предприятия. Выручку можно снять на личный баланс.' },
  { tab:'management', target:'.mn-procurement-budget', title:'Бюджет скупа', text:'Укажите сумму, которую завод может потратить на сырьё, и сохраните бюджет. Это резерв внутри кассы, а не бесплатные деньги.' },
  { tab:'management', target:'.mn-procurement-item', title:'Цены на сырьё', text:'Выберите уголь, металл или медную руду, назначьте цену за единицу и сохраните. Цена 0 отключает скупку. Игроки смогут продавать подходящее сырьё вашему заводу.' },
  { tab:'management', target:'[data-metallurgy-mine-trade] h3', fallback:'[data-metallurgy-mine-trade]', title:'Предложения шахт', text:'Шахты могут предлагать партии со своих складов. Проверьте цену и количество, примите подходящее предложение и дождитесь доставки сырья.' },
  { tab:'warehouse', target:'[data-metallurgy-page="warehouse"] .mn-metallurgy-stock', title:'Сырьевой склад', text:'Здесь видно фактические запасы. Сначала убедитесь, что у вас хватает ингредиентов для нужной технологической карты.' },
  { tab:'production', target:'.mn-metallurgy-recipe', title:'Производство', text:'В рецептуре указаны необходимые ресурсы, количество готовых деталей и их назначение. Укажите число партий и нажмите «Произвести», когда склад и ЖКХ готовы.' },
  { tab:'warehouse', target:'[data-metallurgy-page="warehouse"] .mn-metallurgy-stock:last-of-type article', title:'Продажа готовых деталей', text:'Готовые детали поступают на склад. Укажите количество и цену за единицу, затем нажмите «На биржу». Другие предприятия смогут купить вашу продукцию.' },
  { tab:'management', target:'[data-metallurgy-auto-market] h3', fallback:'[data-metallurgy-auto-market]', title:'Закупки автозаводов', text:'Автозаводы могут размещать заявки на детали. Если есть подходящая заявка и товар на складе, продайте партию и передайте её в доставку. Выручка поступит в кассу.' },
  { tab:'management', target:'[data-metallurgy-tab="management"]', title:'Всё готово к запуску', text:'Подключите ЖКХ → пополните кассу → закупите сырьё → произведите детали → продайте готовую продукцию. Вы можете вернуться к этому гайду в управлении заводом.' },
];

export function createMetallurgyOwnerGuide(modal, selectTab) {
  let overlay = null, index = 0, target = null, frame = 0, previousFocus = null, contentSteps = [], observer = null;
  const viewport = () => ({ w: document.documentElement.clientWidth, h: document.documentElement.clientHeight });
  const visible = el => el && el.getClientRects().length > 0 && !el.closest('[hidden]');
  function findTarget(step) {
    let node = step.target ? modal.querySelector(step.target) : null;
    if (!visible(node) && step.fallback) node = modal.querySelector(step.fallback);
    if (!visible(node) && step.target) node = modal.querySelector(`[data-metallurgy-tab="${step.tab}"]`);
    return node;
  }

  function layout() {
    frame = 0;
    if (!overlay) return;
    if (modal.hidden || !modal.isConnected) { close(false); return; }
    // Market sections may be re-rendered after an asynchronous refresh.
    if (!visible(target)) target = findTarget(contentSteps[index]);
    const {w,h} = viewport();
    const box = overlay.querySelector('.mn-metal-guide-card');
    const hole = overlay.querySelector('.mn-metal-guide-hole');
    const curtains = [...overlay.querySelectorAll('.mn-metal-guide-shade')];
    const rect = visible(target) ? target.getBoundingClientRect() : null;
    const clamp = (v,min,max) => Math.min(Math.max(v,min),max);
    const left = rect ? clamp(rect.left - 5,0,w) : 0;
    const top = rect ? clamp(rect.top - 5,0,h) : 0;
    const right = rect ? clamp(rect.right + 5,0,w) : 0;
    const bottom = rect ? clamp(rect.bottom + 5,0,h) : 0;
    const highlight = rect && right > left && bottom > top;
    const place = (el,x,y,width,height) => Object.assign(el.style,{left:`${x}px`,top:`${y}px`,width:`${width}px`,height:`${height}px`});
    hole.hidden = !highlight;
    if (highlight) {
      place(hole,left,top,right-left,bottom-top);
      place(curtains[0],0,0,w,top); place(curtains[1],0,bottom,w,h-bottom);
      place(curtains[2],0,top,left,bottom-top); place(curtains[3],right,top,w-right,bottom-top);
    } else {
      place(curtains[0],0,0,w,h); curtains.slice(1).forEach(el => place(el,0,0,0,0));
    }
    const bw = box.offsetWidth, bh = box.offsetHeight, gap = 14;
    let x = (w-bw)/2, y = (h-bh)/2;
    if (highlight) {
      x = (left+right-bw)/2;
      if (h-bottom >= bh+gap) y = bottom+gap;
      else if (top >= bh+gap) y = top-bh-gap;
      else if (w-right >= bw+gap) { x = right+gap; y = (top+bottom-bh)/2; }
      else if (left >= bw+gap) { x = left-bw-gap; y = (top+bottom-bh)/2; }
      else y = top > h-bottom ? gap : h-bh-gap;
    }
    box.style.left = `${clamp(x,8,Math.max(8,w-bw-8))}px`;
    box.style.top = `${clamp(y,8,Math.max(8,h-bh-8))}px`;
  }
  function schedule() { if (overlay && !frame) frame = requestAnimationFrame(layout); }

  function showStep() {
    const step = contentSteps[index];
    selectTab(step.tab);
    target = findTarget(step);
    if (visible(target)) target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    overlay.querySelector('[data-guide-count]').textContent = `${index+1} / ${contentSteps.length}`;
    overlay.querySelector('[data-guide-title]').textContent = step.title;
    overlay.querySelector('[data-guide-text]').textContent = step.text;
    overlay.querySelector('[data-guide-progress]').style.width = `${100*(index+1)/contentSteps.length}%`;
    overlay.querySelector('[data-guide-prev]').disabled = index === 0;
    const next = overlay.querySelector('[data-guide-next]');
    next.textContent = index === contentSteps.length-1 ? 'Начать работу' : step.intro ? 'Начать обучение' : 'Далее';
    overlay.querySelector('.mn-metal-guide-card').scrollTop = 0;
    layout(); schedule(); next.focus({preventScroll:true});
  }

  function open({ first = false } = {}) {
    if (overlay || modal.hidden || !modal.isConnected) return;
    contentSteps = first ? [{ tab:'management', intro:true, title:'Поздравляем! Это ваш первый завод!', text:'Вы стали владельцем металлургического предприятия. Давайте разберёмся, как превратить сырьё в продукцию и заработать на её продаже.' }, ...steps] : steps;
    index = 0; previousFocus = document.activeElement;
    overlay = document.createElement('dialog');
    overlay.className = 'mn-metal-guide'; overlay.setAttribute('aria-labelledby','mn-metal-guide-title');
    overlay.innerHTML = `<div class="mn-metal-guide-shade"></div><div class="mn-metal-guide-shade"></div><div class="mn-metal-guide-shade"></div><div class="mn-metal-guide-shade"></div><div class="mn-metal-guide-hole" hidden></div><section class="mn-metal-guide-card"><div class="mn-metal-guide-meta"><span>ГАЙД ВЛАДЕЛЬЦА · МЕТАЛЛУРГИЯ</span><span data-guide-count></span></div><div class="mn-metal-guide-track"><i data-guide-progress></i></div><h2 id="mn-metal-guide-title" data-guide-title></h2><p data-guide-text></p><footer><button type="button" data-guide-skip>Пропустить</button><button type="button" data-guide-prev>Назад</button><button type="button" data-guide-next>Далее</button></footer></section>`;
    document.body.append(overlay);
    overlay.addEventListener('cancel',e=>{e.preventDefault();close();});
    overlay.addEventListener('keydown',e=>e.stopPropagation());
    overlay.addEventListener('keyup',e=>e.stopPropagation());
    overlay.addEventListener('click',e=>{
      const b=e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-guide-skip')) close();
      else if (b.hasAttribute('data-guide-prev') && index>0) {index--;showStep();}
      else if (b.hasAttribute('data-guide-next')) {if(index+1===contentSteps.length)close();else{index++;showStep();}}
    });
    overlay.showModal();
    observer = new MutationObserver(schedule);
    observer.observe(modal,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
    window.addEventListener('resize',schedule); window.addEventListener('scroll',schedule,true);
    window.visualViewport?.addEventListener('resize',schedule);
    showStep();
  }

  function close(returnToManagement = true) {
    if (!overlay) return;
    const old = overlay; overlay = null; target = null;
    observer?.disconnect(); observer = null;
    cancelAnimationFrame(frame); frame = 0;
    window.removeEventListener('resize',schedule); window.removeEventListener('scroll',schedule,true);
    window.visualViewport?.removeEventListener('resize',schedule);
    old.close(); old.remove();
    if (returnToManagement && !modal.hidden && modal.isConnected) {
      selectTab('management'); modal.querySelector('main')?.scrollTo({top:0,behavior:'instant'});
      modal.querySelector('[data-metallurgy-owner-guide]')?.focus({preventScroll:true});
    } else if (previousFocus?.isConnected && !modal.hidden) previousFocus.focus({preventScroll:true});
    previousFocus = null;
  }
  return { open, close };
}
