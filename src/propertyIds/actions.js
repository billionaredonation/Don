import './numbers.css';
import { reference, refreshNumbers, initNumbers } from './numbers.js';

// Only object addresses are translated. Player, contract, transaction, vehicle and item IDs stay unchanged.
const routes = new Set([
  'business-store','business-state-sale','business-utilities','business-payroll','production-wages',
  'utility-requests','water-treatment','ukrgaz','energy-substation','coal-power','nuclear-power','hydro-power',
  'oil-industry','vehicle-industry','job-business','farm-business','farm-work','mine-work','mine-offers',
  'lumber-work','lumber-offers','logistics-business','industry-factory','fruit-factory','tool-assembly-work',
  'wood-processing-work','metallurgy-work','procurement-market','workplace-theft','admin-map-objects'
]);
const businessFields = ['businessId','sourceBusinessId','targetBusinessId','factoryId','plantId','substationId',
  'hubId','stationObjectId','buyerObjectId','farmBusinessId','shopId','warehouseId'];
const rpcFields = {
  purchase_map_asset: 'p_map_object_id', sell_house_to_state: 'p_map_object_id',
  create_house_trade_offer: 'p_house_id', sync_house_map_object: 'p_map_object_id',
  get_house_interior_access: 'p_house_id', get_shared_house_interior_access: 'p_house_id',
  admin_delete_map_object_v2: 'p_object_id', admin_upsert_map_object_v2:'p_object',
};
export function encodeAction(name, body, rpc=false) {
  if (!body || (rpc ? !Object.hasOwn(rpcFields,name) : !routes.has(name))) return null;
  const out = {...body};
  let changed = false;
  function replace(obj,key,kind,required=false) {
    if (obj[key] == null || obj[key]==='') return;
    const ref=reference(obj[key],kind);
    if (!ref) {
      if (required) throw new Error('Не удалось определить ID объекта. Обнови карту.');
      return;
    }
    obj[key]=ref; changed=true;
  }
  if (rpc) {
    if (name==='admin_upsert_map_object_v2') {
      out.p_object={...body.p_object};
      replace(out.p_object,'id');
    } else replace(out,rpcFields[name],name.startsWith('admin_')?undefined:'house',!name.startsWith('admin_'));
  } else {
    for (const key of businessFields) replace(out,key,'business',true);
    if (name==='oil-industry'||name==='vehicle-industry') {
      replace(out,'id','business');
      if (body.data && typeof body.data==='object' && !Array.isArray(body.data)) {
        out.data={...body.data};
        for (const key of ['hub','dealer','sellerId','stationId','hubId','factoryId']) replace(out.data,key,'business');
      }
    }
    if (name==='admin-map-objects' && body.object) {
      out.object={...body.object}; replace(out.object,'id');
    }
    if (['hydro-power','coal-power','nuclear-power','industry-factory'].includes(name)) replace(out,'targetId','business',true);
    if (['water-treatment','ukrgaz','energy-substation'].includes(name)) replace(out,'houseId',undefined,true);
    if (name==='utility-requests') replace(out,'supplier','business',true);
    if (name==='utility-requests' || name==='business-utilities') {
      const field = name==='business-utilities'?'objectIds':'ids';
      if (Array.isArray(body[field])) {
        const ids = new Map();
        for (const id of body[field]) {
          const ref=reference(id);
          if (ref) ids.set(ref.mnProperty.revision,ref);
        }
        if (ids.size>1) throw new Error('Указано несколько объектов. Открой карточку заново.');
        if (ids.size) { out[field]=[...ids.values()]; changed=true; }
        else if (body[field].length || name==='utility-requests') throw new Error('Не удалось определить ID объекта.');
      }
    }
  }
  return changed ? {route:name,rpc,body:out} : null;
}

export function installNumberActions(client, invoke) {
  initNumbers(client);
  const original=client.rpc.bind(client);
  client.rpc=(name,body,options)=>{
    if (!Object.hasOwn(rpcFields,name)) return original(name,body,options);
    return (async()=>{
      await refreshNumbers();
      const request=encodeAction(name,body,true);
      if (!request) return original(name,body,options);
      const result=await invoke('mn-object-action',{body:request});
      if (result.error) {
        try {
          const err=await result.error.context.clone().json();
          result.error=Object.assign(new Error(err.message||err.error||result.error.message),err);
        } catch {}
      }
      return result;
    })();
  };
  return async (name,options,...rest)=>{
    if (!routes.has(name)) return invoke(name,options,...rest);
    await refreshNumbers();
    const request=encodeAction(name,options?.body);
    if (!request) return invoke(name,options,...rest);
    const result = await invoke('mn-object-action',{...options,body:request},...rest);
    if (result.error?.context?.status === 409) {
      const details=await result.error.context.clone().json().catch(()=>({}));
      if (details.error==='MN_STALE_PROPERTY') {
        result.error=new Error('Этот ID уже освобождён или выдан заново. Перезайди в игру.');
      }
    }
    return result;
  };
}
