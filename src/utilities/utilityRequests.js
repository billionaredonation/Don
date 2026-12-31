import { lookup, propertyLabel } from '../propertyIds/numbers.js';
import { supabase } from '../supabaseClient.js';
import { getWaterError } from '../waterTreatment/waterTreatmentApi.js';
import { getGasError } from '../ukrGaz/ukrGazApi.js';
import { getSubstationError } from '../energySubstation/energySubstationApi.js';
import './utilityRequests.css';

const services = {
  water: ['💧 Вода', 'л', 10],
  power: ['⚡ Электричество', 'кВт·ч', 4],
  gas: ['🔥 Газ', 'ед.', 10],
};
const messages = {
  UR_DENIED_SUPPLIER:'Заявки доступны владельцу предприятия и его представителям.',
  MN_STALE_PROPERTY:'Этот ID больше не относится к объекту. Открой карту заново.',
  UR_INPUT:'Не удалось обработать данные целиком. Проверь идентификаторы объекта и размер запроса.',
  UR_OBJECT:'Не удалось точно определить объект. Открой его заново.',
  UR_DENIED:'Доступ есть только у владельца или назначенного им представителя.',
  UR_SUPPLIER:'Поставщик недоступен. Обнови список.',
  UR_PENDING:'Заявка на эту услугу уже отправлена. Обнови список.',
  UR_EXISTS:'Договор уже есть. Проверь входящие предложения.',
  UR_STALE:'Заявка уже закрыта. Обнови список.',
  UR_PLAYER:'Не удалось найти игровой профиль.',
  UR_DELEGATE:'Укажи Telegram ID другого зарегистрированного игрока.',
  UR_TRANSFORMER:'У подстанции нет доступных трансформаторов.',
  UR_PRICE:'Проверь тариф. Допустимо до двух знаков после запятой.',
  UR_FEE:'Подключение света стоит от 500 ₴. Укажи целую сумму.',
  UR_OFFER_FAILED:'Поставщик не подтвердил договор. Подключение не оформлено.',
  TELEGRAM_SESSION_INVALID:'Открой игру заново через Telegram.',
};
const results = {
  pending:'Заявка отправлена. Ждём решения поставщика.',
  approved:'Заявка одобрена. Договор отправлен абоненту.',
  expired:'Заявка устарела и закрыта. Проверь владельца и действующие договоры.',
  rejected:'Заявка отклонена.', cancelled:'Заявка отозвана.',
  grant:'Доступ к заявкам выдан.', revoke:'Доступ отозван.',
};
const esc = v => String(v ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;');
const button = (action, text, value='', cls='') =>
  `<button type="button" class="${cls}" data-action="${action}" data-value="${esc(value)}">${text}</button>`;

async function request(payload) {
  const initData = window.Telegram?.WebApp?.initData;
  if (!initData) throw new Error(messages.TELEGRAM_SESSION_INVALID);
  const {data,error} = await supabase.functions.invoke('utility-requests',{
    body:{initData,...payload},
    signal:AbortSignal.timeout?.(25000),
  });
  if (!error && data?.ok) return data.result;
  let code = data?.error;
  try { code ||= (await error.context.clone().json()).error; } catch {}
  if (code==='UR_DENIED' && payload.action==='inbox') code='UR_DENIED_SUPPLIER';
  for (const translate of [getWaterError,getGasError,getSubstationError]) {
    const message = code && translate(code);
    if (message && message !== code) throw new Error(message);
  }
  throw new Error(messages[code] || 'Нет подтверждения от сервера. Обнови список перед повтором.');
}

function objectLabel(label, id) {
  const row=lookup(id);
  if (row) {
    const keys=new Set([row.id,...row.aliases]);
    const title=String(label??'').split(' · ').filter(part=>!keys.has(part)).join(' · ');
    return `<b>${esc(title)}</b><p class="mn-ur-id">${esc(propertyLabel(id))}</p>`;
  }
  const title = String(label ?? '');
  const key = String(id ?? '');
  const alreadyShown = title.split(' · ').includes(key);
  return `<b>${esc(title || key)}</b>${title && key && !alreadyShown
    ? `<p class="mn-ur-id">ID ${esc(key)}</p>` : ''}`;
}

function consumerView(data,service) {
  const providers = data.providers.filter(p=>p.service===service);
  const tabs = Object.entries(services).map(([k,[title]]) =>
    button('tab',title,k,k===service?'selected':'')).join('');
  const last = data.latest[service];
  const providerName = id => providers.find(p=>p.id===id)?.label;
  const deals = Array.isArray(data.contracts)
    ? data.contracts.filter(d=>d.service===service)
    : [data.deals[service]].filter(Boolean);
  let rows = deals.map(deal => `<article>
    <b>${deal.status==='active'?'Договор уже действует':'Договор готов к принятию'}</b>
    ${deal.supplier ? `<div>${objectLabel(providerName(deal.supplier),deal.supplier)}</div>` : ''}
    <p>${esc(deal.price)} ₴ / ${services[service][1]} · подключение ${esc(deal.fee)} ₴</p>
    ${deal.status==='offered'?button('contract','Перейти к договору','','primary'):''}
  </article>`).join('');
  if (last?.status==='pending') {
    rows += `<article><b>На рассмотрении</b><div>${objectLabel(providerName(last.supplier),last.supplier)}</div>
      ${button('cancel','Отозвать заявку',last.id)}</article>`;
  } else if (!deals.length) {
    rows = last?.status==='rejected'?'<p>Поставщик отклонил предыдущую заявку. Можно выбрать другого.</p>':'';
    rows += providers.map(p=>`<article>${objectLabel(p.label,p.id)}
      <p>${p.auto?`Автоодобрение · ${services[service][2]} ₴ / ${services[service][1]}${service==='power'?' · подключение 2 000 ₴':''}`:'Решение и тариф определяет поставщик'}</p>
      ${button('apply','Подать заявку',p.id,'primary')}</article>`).join('') || '<p>В этом городе пока нет поставщиков с владельцем.</p>';
  }
  return `${objectLabel(data.name,data.consumer)}<nav>${tabs}</nav>${rows}
    <p>Заявка бесплатна. Проверь условия и прими договор отдельно, чтобы оплатить подключение.</p>`;
}

function supplierView(data,service) {
  const [name,unit,price] = services[service];
  const rows = data.requests.map(r=>`<article>${objectLabel(r.label,r.consumer)}
    <p>${new Date(r.created).toLocaleString('ru-RU')}</p>
    <div><label>Тариф, ₴ / ${unit}<input type="number" name="price" step="0.01" min="${service==='power'?0:10}" value="${price}" required></label>
    ${service==='power'?'<label>Подключение, ₴<input type="number" min="500" name="fee" value="2000" required></label>':''}</div>
    <div>${button('reject','Отклонить',r.id)}${button('approve','Одобрить',r.id,'primary')}</div></article>`).join('');
  return `<b>${name} · На рассмотрении (${data.requests.length})</b>
    ${data.auto?'<p>Новые заявки одобряются автоматически.</p>':''}
    ${rows || '<p>Ожидающих заявок нет.</p>'}
    ${data.owner?`<article><b>Уполномоченные</b>
      <p>Могут отвечать на заявки только этого предприятия и выставлять тариф. Доступа к кассе не получают.</p>
      ${data.delegates.map(d=>`<div><span>${esc(d.name)} · ${esc(d.id)}</span>${button('revoke','Отозвать',d.id)}</div>`).join('')}
      <div><label>Telegram ID игрока<input type="text" inputmode="numeric" name="delegate" placeholder="ID игрока"></label>
      ${button('grant','Назначить')}</div></article>`:''}`;
}

export function openUtilityRequests(context,onReturn=()=>{}) {
  if (document.querySelector('.mn-ur')) return;
  const supplier = Boolean(context.supplier);
  let service = context.service || 'water', data, busy = false;
  const dialog = document.createElement('dialog');
  dialog.className='mn-ur';
  dialog.setAttribute('aria-label',supplier?'Входящие заявки':'Заявки на подключение');
  dialog.innerHTML=`<header><strong>${dialog.getAttribute('aria-label')}</strong>${button('reload','Обновить')}${button('back','Закрыть')}</header>
    <p role="status"></p><section></section>`;
  const panel=dialog.querySelector('section'), note=dialog.querySelector('[role=status]');
  const render=()=>{ panel.innerHTML=supplier?supplierView(data,service):consumerView(data,service); };
  function close(showContract = false) {
    dialog.close();
    dialog.remove();
    void onReturn(showContract);
  }
  async function run(change) {
    if (busy) return;
    busy=true;
    note.textContent=change?'Отправляем…':'Загрузка…';
    dialog.querySelectorAll('button:not([data-action=back]),input').forEach(el=>{el.disabled=true;});
    let success='';
    try {
      if (change) {
        const result=await request({...context,service,...change});
        if (!dialog.isConnected) return void onReturn();
        success=result.status==='approved'&&!supplier?'Одобрено автоматически. Проверь договор.':results[result.status];
        panel.replaceChildren();
      }
      data=await request({...context,action:supplier?'inbox':'list'});
      render();
      note.textContent=success;
    } catch (error) {
      note.textContent=[success,error.message].filter(Boolean).join(' ');
    } finally {
      busy=false;
      dialog.querySelectorAll('button,input').forEach(el=>{el.disabled=false;});
    }
  }
  dialog.onclick=event=>{
    const el=event.target.closest('button[data-action]');
    if (!el) return;
    const {action,value}=el.dataset;
    if (action==='back') return close();
    if (busy) return;
    if (action==='contract') return close(true);
    if (action==='reload') return void run();
    if (action==='tab') { service=value; note.textContent=''; return render(); }
    if (action==='apply') return void run({action,supplier:value});
    if (action==='grant'||action==='revoke') {
      const delegate=value||panel.querySelector('[name=delegate]').value.trim();
      if (!/^\d{1,20}$/.test(delegate)) {note.textContent=messages.UR_DELEGATE;return;}
      return void run({action,delegate});
    }
    const change={action,requestId:value};
    if (action==='approve') {
      for (const input of el.closest('article').querySelectorAll('input')) {
        if (!input.reportValidity()) return;
        change[input.name]=input.value;
      }
    }
    void run(change);
  };
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  document.body.append(dialog);
  dialog.showModal();
  void run();
}

export function addSupplierInbox(container,service,supplier,city) {
  const open=document.createElement('button');
  open.className='mn-ur-launch';
  open.type='button';
  open.textContent='Входящие заявки и полномочия';
  open.onclick=()=>openUtilityRequests({supplier,service,city});
  container.prepend(open);
}
