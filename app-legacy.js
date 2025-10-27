(async () => {
  const FILE_PREFIX = 'orders_matrixify_extended_PATCH_TEST3';
  const START_INDEX = 0;
  const LIMIT = 3;

  const MAX_RETRIES = 3;

  const PER_REQUEST_MS_MIN = 1000;
  const PER_REQUEST_MS_MAX = 2000;

  const MID_COOL_EVERY = 50;
  const MID_COOL_MS = 6000;

  const HEAVY_COOL_EVERY = 1000;
  const HEAVY_COOL_MS = 30000;

  const BATCH_SIZE = 1000;

  const T = s => (s||'').replace(/\s+/g,' ').trim();

  const F = s => {
    let x=(s||'').replace(/\s/g,'').replace(/[^\d,.\-]/g,'');
    if(!x) return 0;
    const ci=x.lastIndexOf(','), di=x.lastIndexOf('.');
    if(ci>di) {
      x=x.replace(/\./g,'').replace(',', '.');
    } else {
      x=x.replace(/,/g,'');
    }
    return Number(x);
  };

  const D = txt => {
    const m=(txt||'').match(/Bestelldatum:\s*(\d{2})\.(\d{2})\.(\d{4})(?:\s*\((\d{2}):(\d{2}):(\d{2})\))?/);
    if(!m) return '';
    const [,dd,mm,yyyy,hh='00',mi='00',ss='00']=m;
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}`;
  };

  const fmtMoney = n => n.toFixed(2).replace('.',',');

  const fmtRatePct = n => {
    const v = (parseFloat(n || 0) / 100).toString();
    return v.replace('.', ',');
  };

  const delay = ms => new Promise(r=>setTimeout(r,ms));
  const jitter = () =>
    Math.floor(PER_REQUEST_MS_MIN + Math.random()*(PER_REQUEST_MS_MAX-PER_REQUEST_MS_MIN));

  const qcsv = v => `"${(v??'').toString().replace(/"/g,'""')}"`;

  const extractPricesFromCell = td => {
    if (!td) return [];
    const ps = Array.from(td.querySelectorAll('p'));
    const vals = [];
    ps.forEach(p => {
      const txt = T(p.textContent || '');
      if (!txt) return;
      const hasStrike = p.querySelector('strike');
      if (hasStrike) return;
      const num = F(txt);
      if (num > 0) vals.push(num);
    });
    if (!ps.length) {
      const raw = T(td.textContent || '');
      const n = F(raw);
      if (n > 0) vals.push(n);
    }
    return vals;
  };

  const extractUnitPriceFromCell = td => {
    const vals = extractPricesFromCell(td);
    if (!vals.length) return 0;
    return vals[vals.length - 1];
  };

  const extractTotalFromCell = td => {
    if (!td) return 0;
    const raw = T(td.textContent || '');
    const n = F(raw);
    return n || 0;
  };

  const headers=[
    "Name","Command","Send Receipt","Inventory Behaviour","Number","Phone","Email","Note","Tags","Tags Command",
    "Cancelled At","Cancel: Reason","Cancel: Send Receipt","Cancel: Refund","Processed At","Closed At","Currency",
    "Source","Source Identifier","Source URL","Weight Total","Tax 1: Title","Tax 1: Rate","Tax 1: Price",
    "Tax 2: Title","Tax 2: Rate","Tax 2: Price","Tax 3: Title","Tax 3: Rate","Tax 3: Price","Tax: Included",
    "Tax: Total","Payment: Status","Additional Details","Customer: ID","Customer: Email","Customer: Phone",
    "Customer: First Name","Customer: Last Name","Customer: Note","Customer: State","Customer: Tags",
    "Billing: First Name","Billing: Last Name","Billing: Name","Billing: Company","Billing: Phone",
    "Billing: Address 1","Billing: Address 2","Billing: Zip","Billing: City","Billing: Province",
    "Billing: Province Code","Billing: Country","Billing: Country Code","Shipping: First Name",
    "Shipping: Last Name","Shipping: Name","Shipping: Company","Shipping: Phone","Shipping: Address 1",
    "Shipping: Address 2","Shipping: Zip","Shipping: City","Shipping: Province","Shipping: Province Code",
    "Shipping: Country","Shipping: Country Code","Line: Type","Line: Command","Line: Product ID",
    "Line: Product Handle","Line: Title","Line: Name","Line: Variant ID","Line: Variant Title","Line: SKU",
    "Line: Quantity","Line: Price","Line: Discount","Line: Grams","Line: Requires Shipping","Line: Vendor",
    "Line: Properties","Line: Gift Card","Line: Force Gift Card","Line: Taxable","Line: Tax 1 Title",
    "Line: Tax 1 Rate","Line: Tax 1 Price","Line: Tax 2 Title","Line: Tax 2 Rate","Line: Tax 2 Price",
    "Line: Tax 3 Title","Line: Tax 3 Rate","Line: Tax 3 Price","Line: Fulfillment Service","Line: Variant Barcode",
    "Refund: ID","Refund: Created At","Refund: Note","Refund: Restock","Refund: Restock Type",
    "Refund: Restock Location","Refund: Send Receipt","Refund: Generate Transaction","Transaction: Kind",
    "Transaction: Processed At","Transaction: Amount","Transaction: Currency","Transaction: Status",
    "Transaction: Gateway","Transaction: Force Gateway","Transaction: Test","Transaction: Authorization",
    "Transaction: Parent ID","Fulfillment: ID","Fulfillment: Status","Fulfillment: Processed At",
    "Fulfillment: Tracking Company","Fulfillment: Location","Fulfillment: Shipment Status",
    "Fulfillment: Tracking Number","Fulfillment: Tracking URL","Fulfillment: Send Receipt"
  ];

  const orderRows = Array.from(document.querySelectorAll('tr.GridRow'));

  const orders = orderRows.map(row => {
    const linkEl = row.querySelector('a[title="Bestellung anzeigen"]');
    if (!linkEl) return null;
    const href = linkEl.href;
    const orderNo = T(linkEl.textContent || '');

    let remarkRaw = '';
    const remarkEl = row.querySelector('.OrderBrowseRemark');
    if (remarkEl) {
      remarkRaw = T(remarkEl.textContent || '');
      if (remarkRaw === '---') remarkRaw = '';
    }

    return { href, orderNo, remark: remarkRaw };
  }).filter(Boolean);

  const sliceOrders = orders.slice(START_INDEX, START_INDEX + LIMIT);

  const overlay = document.createElement('div');
  overlay.style.position = 'fixed';
  overlay.style.zIndex = 999999;
  overlay.style.top = '20px';
  overlay.style.right = '20px';
  overlay.style.fontFamily = 'system-ui, sans-serif';
  overlay.style.background = '#0f172a';
  overlay.style.color = '#fff';
  overlay.style.border = '1px solid #1e293b';
  overlay.style.borderRadius = '8px';
  overlay.style.padding = '16px';
  overlay.style.boxShadow = '0 20px 40px rgba(0,0,0,0.6)';
  overlay.style.width = '260px';
  overlay.style.fontSize = '12px';
  overlay.style.lineHeight = '1.4';
  overlay.style.pointerEvents = 'none';

  const statusLine = document.createElement('div');
  statusLine.textContent = `Orders: 0/${sliceOrders.length} • Starting…`;
  statusLine.style.fontSize = '13px';
  statusLine.style.fontWeight = '600';
  statusLine.style.marginBottom = '8px';

  const batchLine = document.createElement('div');
  batchLine.textContent = `Batch: 0 • Index: 0`;
  batchLine.style.marginBottom = '8px';
  batchLine.style.color = '#94a3b8';

  const barOuter = document.createElement('div');
  barOuter.style.width = '100%';
  barOuter.style.height = '6px';
  barOuter.style.background = '#1e293b';
  barOuter.style.borderRadius = '999px';
  barOuter.style.overflow = 'hidden';
  barOuter.style.marginBottom = '12px';

  const barInner = document.createElement('div');
  barInner.style.height = '100%';
  barInner.style.width = '0%';
  barInner.style.background = '#16a34a';
  barInner.style.transition = 'width 0.2s linear';
  barOuter.appendChild(barInner);

  const logBox = document.createElement('div');
  logBox.style.background = '#1e253e';
  logBox.style.borderRadius = '6px';
  logBox.style.padding = '8px';
  logBox.style.fontFamily = 'ui-monospace, SFMono-Regular, monospace';
  logBox.style.fontSize = '11px';
  logBox.style.maxHeight = '140px';
  logBox.style.overflow = 'auto';
  logBox.style.whiteSpace = 'pre-wrap';
  logBox.textContent = '';

  overlay.appendChild(statusLine);
  overlay.appendChild(batchLine);
  overlay.appendChild(barOuter);
  overlay.appendChild(logBox);
  document.body.appendChild(overlay);

  const pushLog = msg => {
    logBox.textContent += msg + '\n';
    logBox.scrollTop = logBox.scrollHeight;
  };

  const updateProgress = (done, total) => {
    const pct = total === 0 ? 0 : Math.floor((done/total)*100);
    barInner.style.width = pct + '%';
    statusLine.textContent = `Orders: ${done}/${total} • ${done===total?'Completed':'Running'}`;
  };

  const updateBatchInfo = (index) => {
    const batch = Math.floor(index / BATCH_SIZE);
    const within = index % BATCH_SIZE;
    batchLine.textContent = `Batch: ${batch} • Index: ${within}`;
  };

  const toCsv = rows =>
    [headers.join(',')]
      .concat(rows.map(r => headers.map(h=>qcsv(r[h])).join(',')))
      .join('\n');

  const download = (rows, namePrefix) => {
    const ts = new Date().toISOString().replace(/[:.]/g,'-');
    const blob = new Blob([toCsv(rows)], {type:'text/csv;charset=utf-8'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=`${namePrefix}_${ts}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const fetchWithRetry = async url => {
    let last;
    for(let k=1;k<=MAX_RETRIES;k++){
      try{
        const res = await fetch(url,{credentials:'include'});
        if(!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.text();
      }catch(e){
        last=e;
        pushLog(`retry ${k} after error ${e}`);
        await delay(500*k);
      }
    }
    throw last;
  };

  const extractEmail = doc => {
    const pTag = Array.from(doc.querySelectorAll('#payment_address400 p'))
      .find(p => /E-?Mail:/i.test(p.textContent));
    if (!pTag) return '';
    const m = pTag.textContent.match(/E-?Mail:\s*([^\s]+)/i);
    return m ? m[1].trim() : '';
  };

  const extractPhoneFromBlock = blockEl => {
    if(!blockEl) return '';
    const pTag = Array.from(blockEl.querySelectorAll('p'))
      .find(p => /Telefon:/i.test(p.textContent));
    if(!pTag) return '';
    let raw = pTag.textContent.replace(/.*Telefon:\s*/i,'');
    raw = raw.replace(/[^+\d]/g,'').trim();
    return raw ? `'`+raw : '';
  };

  const parseAddressBlockFor = (doc, selector) => {
    const node = doc.querySelector(selector);
    if(!node) {
      return {first:'',last:'',street:'',zip:'',city:'',country:'',phone:''};
    }

    const lines = Array.from(node.querySelectorAll('p'))
      .map(p => T(p.textContent))
      .filter(Boolean);

    const nameIdx = lines.findIndex(x=>/^(Herr|Frau)\b/i.test(x));
    const nameLine = nameIdx>=0 ? lines[nameIdx] : (lines[0]||'');

    const streetLine = (nameIdx>=0 ? lines.slice(nameIdx+1) : lines.slice(1))
      .find(l => /\d/.test(l) && !/^Telefon:/i.test(l) && !/^E-?Mail:/i.test(l)) || '';

    const zipCityLine = lines.find(l => /^\d{3,6}\s+.+$/.test(l)) || '';
    const countryLine = lines.find(l => /Schweiz|Suisse|Switzerland/i.test(l)) || 'Schweiz';
    const phone = extractPhoneFromBlock(node);

    let first='', last='';
    if(nameLine){
      const n = nameLine.replace(/^(Herr|Frau)\s*/i,'').trim().split(' ');
      first = n.slice(0, n.length-1).join(' ');
      last = n.slice(-1).join(' ');
    }

    let zip='', city='';
    if(zipCityLine){
      const m = zipCityLine.match(/^(\d{3,6})\s+(.+)$/);
      if(m){ zip=m[1]; city=m[2]; }
    }

    return {
      first,
      last,
      street: streetLine,
      zip,
      city,
      country: countryLine,
      phone
    };
  };

  const isSystemName = (s) => {
    if (!s) return true;
    const lower = s.toLowerCase();
    if (lower.includes('abweichende') && lower.includes('lieferadresse')) return true;
    if (lower === 'abweichende') return true;
    if (lower === 'lieferadresse') return true;
    if (lower === 'abweichende lieferadresse') return true;
    return false;
  };

  const isMeaningfulShipping = (ship, bill) => {
    const streetOk = ship.street && /\d/.test(ship.street);
    const zipOk = ship.zip && /^\d{3,6}$/.test(ship.zip);
    const nameOk =
      (ship.first && !isSystemName(ship.first)) ||
      (ship.last && !isSystemName(ship.last));
    if (!(streetOk && zipOk && nameOk)) return false;
    return true;
  };

  const cleanupGateway = raw => {
    const base = (raw||'').split(/Transaktions-Nr|,|\n|\r|\/|  +/)[0] || '';
    const firstWord = base.trim().split(/\s+/)[0] || '';
    return firstWord || 'manual';
  };

  let out = [];

  for (let i=0; i<sliceOrders.length; i++){
    updateBatchInfo(i);
    const {href, orderNo: orderNoFromList, remark} = sliceOrders[i];
    pushLog(`Start ${orderNoFromList}`);

    let html;
    try {
      html = await fetchWithRetry(href);
    } catch(err) {
      pushLog(`ERROR fetch ${orderNoFromList}: ${err}`);
      await delay(jitter());
      continue;
    }

    const doc = new DOMParser().parseFromString(html,'text/html');
    const body = T(doc.body.innerText||'');
    const processedAt = D(body);

    const billing = parseAddressBlockFor(doc, '#payment_address400');
    const shippingRaw = parseAddressBlockFor(doc, '#delivery_address400');
    const shipping = isMeaningfulShipping(shippingRaw, billing)
      ? shippingRaw
      : billing;

    const email = extractEmail(doc);
    const customerPhone = billing.phone || shipping.phone || '';

    const vatRows = Array.from(
      body.matchAll(/Inkl\.\s*([\d.,]+)%\s*MwSt\s*von\s*CHF\s*([\d.,]+)\s*=\s*CHF\s*([\d.,]+)/gi)
    ).map(m=>({
      ratePct:Number(m[1].replace(',','.')),
      tax:F(m[3])
    }));
    const tax1 = vatRows[0]||null;
    const tax2 = vatRows[1]||null;
    const tax3 = vatRows[2]||null;
    const taxTotal = vatRows.reduce((s,t)=>s+(t?.tax||0),0);

    const trs = Array.from(
      doc.querySelectorAll('table.orderlist tbody tr, table.delivery_addresslabel_blank400 tbody tr')
    );

    const items=[];
    trs.forEach(r=>{
      const tds=r.querySelectorAll('td');
      if(tds.length>=5 && /border-top/i.test(tds[0]?.getAttribute('style')||'')){
        const qty=Number(
          (T(tds[0].innerText).match(/(\d+(?:[.,]\d+)?)/)||['1'])[1].replace(',','.')
        )||1;

        const title=T(
          (tds[1].querySelector('b p')?.textContent)||
          (tds[1].querySelector('b')?.textContent)||
          ''
        );

        let sku=(T(tds[1].innerText).match(/Artikel-?Nr:\s*([^\n]+)/i)||[])[1]||'';
        sku=T(
          sku.replace(/Artikel\s*ist\s*lieferbar.*$/i,'')
        ).replace(/\b(No)\s+(\d+)\b/i,(_,p,d)=>`${p}+${d}`);

        const unitPrice = extractUnitPriceFromCell(tds[2]);
        const lineTotal = extractTotalFromCell(tds[4]) || unitPrice * qty;

        if(title) items.push({title,sku,qty,unitPrice,lineTotal});
      }
    });

    let shippingLabel='';
    let shippingAmount=0;
    const candidateRows = Array.from(doc.querySelectorAll('tr.delivery_noprint400.font_small400')).length
      ? Array.from(doc.querySelectorAll('tr.delivery_noprint400.font_small400'))
      : Array.from(doc.querySelectorAll('tr'));
    for(const row of candidateRows){
      const txt = T(row.innerText||'');
      const hasAmt = /\bCHF\s*[\d\.\s,]+/.test(txt);
      const hasLbl = /(Swiss[-\s]?Express|PostPac|Versand|Liefer(?:art|kosten)|Shipping)/i.test(txt)
        || /inkl\.\s*[\d.,]+%/i.test(txt);
      if(hasAmt && hasLbl){
        const tds = row.querySelectorAll('td');
        shippingLabel = T((tds[0]||row).innerText||'');
        shippingLabel = shippingLabel.replace(/\s+/g,' ').trim();
        shippingAmount = F((tds[tds.length-1]||row).innerText||'');
        if(shippingAmount>0) break;
      }
    }

    const zahlartMatch = body.match(/Zahlart:\s*([^\n]+)/);
    const rawGateway = zahlartMatch ? zahlartMatch[1] : '';
    const transactionGateway = cleanupGateway(rawGateway);

    const noteText=(body.match(/Bemerkungen[\s\S]*?\n([^\n]+)/i)||[])[1]||'';
    const tracking=(body.match(/\b(\d[\d\.\s-]{6,}\d)\b/)||[])[1]||'';

    const base={
      Name:orderNoFromList,
      Command:'REPLACE',
      'Send Receipt':'FALSE',
      'Inventory Behaviour':'bypass',
      Number:orderNoFromList,
      Phone:customerPhone,
      Email:email,
      Note:noteText,
      Tags:'legacy-import',
      'Tags Command':'REPLACE',
      'Cancelled At':'',
      'Cancel: Reason':'',
      'Cancel: Send Receipt':'FALSE',
      'Cancel: Refund':'',
      'Processed At':processedAt,
      'Closed At':'',
      Currency:'CHF',
      Source:'legacy',
      'Source Identifier':orderNoFromList,
      'Source URL':href,
      'Weight Total':'',

      'Tax 1: Title':tax1?'MwSt.':'',
      'Tax 1: Rate':tax1?fmtRatePct(tax1.ratePct):'',
      'Tax 1: Price':tax1?fmtMoney(tax1.tax):'',
      'Tax 2: Title':tax2?'MwSt.':'',
      'Tax 2: Rate':tax2?fmtRatePct(tax2.ratePct):'',
      'Tax 2: Price':tax2?fmtMoney(tax2.tax):'',
      'Tax 3: Title':tax3?'MwSt.':'',
      'Tax 3: Rate':tax3?fmtRatePct(tax3.ratePct):'',
      'Tax 3: Price':tax3?fmtMoney(tax3.tax):'',
      'Tax: Included':'TRUE',
      'Tax: Total':taxTotal?fmtMoney(taxTotal):'',

      'Payment: Status':'paid',
      'Additional Details':'',

      'Customer: ID':'',
      'Customer: Email':email,
      'Customer: Phone':customerPhone,
      'Customer: First Name':billing.first,
      'Customer: Last Name':billing.last,
      'Customer: Note':remark || '',
      'Customer: State':'enabled',
      'Customer: Tags':'legacy-import',

      'Billing: First Name':billing.first,
      'Billing: Last Name':billing.last,
      'Billing: Name':`${billing.first} ${billing.last}`.trim(),
      'Billing: Company':'',
      'Billing: Phone':billing.phone || customerPhone,
      'Billing: Address 1':billing.street,
      'Billing: Address 2':'',
      'Billing: Zip':billing.zip,
      'Billing: City':billing.city,
      'Billing: Province':'',
      'Billing: Province Code':'',
      'Billing: Country':billing.country || 'Schweiz',
      'Billing: Country Code':'',

      'Shipping: First Name':shipping.first,
      'Shipping: Last Name':shipping.last,
      'Shipping: Name':`${shipping.first} ${shipping.last}`.trim(),
      'Shipping: Company':'',
      'Shipping: Phone':shipping.phone || billing.phone || customerPhone,
      'Shipping: Address 1':shipping.street,
      'Shipping: Address 2':'',
      'Shipping: Zip':shipping.zip,
      'Shipping: City':shipping.city,
      'Shipping: Province':'',
      'Shipping: Province Code':'',
      'Shipping: Country':shipping.country || 'Schweiz',
      'Shipping: Country Code':'',

      'Refund: ID':'',
      'Refund: Created At':'',
      'Refund: Note':'',
      'Refund: Restock':'',
      'Refund: Restock Type':'',
      'Refund: Restock Location':'',
      'Refund: Send Receipt':'FALSE',
      'Refund: Generate Transaction':'',

      'Fulfillment: ID':'',
      'Fulfillment: Status':'success',
      'Fulfillment: Processed At':processedAt,
      'Fulfillment: Tracking Company':shippingLabel||'',
      'Fulfillment: Location':'',
      'Fulfillment: Shipment Status':'delivered',
      'Fulfillment: Tracking Number':tracking,
      'Fulfillment: Tracking URL':'',
      'Fulfillment: Send Receipt':'FALSE'
    };

    const orderTotal = items.reduce((s,it)=>s+it.lineTotal,0) + (shippingAmount||0);

    let firstRow = true;
    items.forEach(it=>{
      const r={...base};
      r['Line: Type']='Line Item';
      r['Line: Command']='';
      r['Line: Product ID']='';
      r['Line: Product Handle']=it.title.toLowerCase()
        .replace(/[^a-z0-9]+/g,'-')
        .replace(/(^-|-$)/g,'');
      r['Line: Title']=it.title;
      r['Line: Name']=it.title;
      r['Line: Variant ID']='';
      r['Line: Variant Title']='';
      r['Line: SKU']=it.sku;
      r['Line: Quantity']=it.qty;
      r['Line: Price']=fmtMoney(it.unitPrice);
      r['Line: Discount']='';
      r['Line: Grams']='';
      r['Line: Requires Shipping']='TRUE';
      r['Line: Vendor']='';
      r['Line: Properties']='';
      r['Line: Gift Card']='';
      r['Line: Force Gift Card']='';
      r['Line: Taxable']='TRUE';

      r['Line: Tax 1 Title']='';
      r['Line: Tax 1 Rate']='';
      r['Line: Tax 1 Price']='';
      r['Line: Tax 2 Title']='';
      r['Line: Tax 2 Rate']='';
      r['Line: Tax 2 Price']='';
      r['Line: Tax 3 Title']='';
      r['Line: Tax 3 Rate']='';
      r['Line: Tax 3 Price']='';
      r['Line: Fulfillment Service']='';
      r['Line: Variant Barcode']='';

      r['Refund: ID']='';
      r['Refund: Created At']='';
      r['Refund: Note']='';
      r['Refund: Restock']='';
      r['Refund: Restock Type']='';
      r['Refund: Restock Location']='';
      r['Refund: Send Receipt']='FALSE';
      r['Refund: Generate Transaction']='';

      r['Transaction: Kind']=firstRow?'sale':'';
      r['Transaction: Processed At']=firstRow?processedAt:'';
      r['Transaction: Amount']=firstRow?fmtMoney(orderTotal):'';
      r['Transaction: Currency']=firstRow?'CHF':'';
      r['Transaction: Status']=firstRow?'success':'';
      r['Transaction: Gateway']=firstRow?transactionGateway:'';
      r['Transaction: Force Gateway']='';
      r['Transaction: Test']='';
      r['Transaction: Authorization']='';
      r['Transaction: Parent ID']='';

      r['Fulfillment: ID']='';
      r['Fulfillment: Status']='success';
      r['Fulfillment: Processed At']=processedAt;
      r['Fulfillment: Tracking Company']=shippingLabel||'';
      r['Fulfillment: Location']='';
      r['Fulfillment: Shipment Status']='delivered';
      r['Fulfillment: Tracking Number']=tracking;
      r['Fulfillment: Tracking URL']='';
      r['Fulfillment: Send Receipt']='FALSE';

      out.push(r);
      firstRow=false;
    });

    if((shippingAmount||0)>0){
      const s={...base};
      s['Line: Type']='Shipping Line';
      s['Line: Command']='';
      s['Line: Product ID']='';
      s['Line: Product Handle']='';
      s['Line: Title']=shippingLabel||'Shipping';
      s['Line: Name']=shippingLabel||'Shipping';
      s['Line: Variant ID']='';
      s['Line: Variant Title']='';
      s['Line: SKU']='';
      s['Line: Quantity']='1';
      s['Line: Price']=fmtMoney(shippingAmount);
      s['Line: Discount']='';
      s['Line: Grams']='';
      s['Line: Requires Shipping']='TRUE';
      s['Line: Vendor']='';
      s['Line: Properties']='';
      s['Line: Gift Card']='';
      s['Line: Force Gift Card']='';
      s['Line: Taxable']='TRUE';

      s['Line: Tax 1 Title']='';
      s['Line: Tax 1 Rate']='';
      s['Line: Tax 1 Price']='';
      s['Line: Tax 2 Title']='';
      s['Line: Tax 2 Rate']='';
      s['Line: Tax 2 Price']='';
      s['Line: Tax 3 Title']='';
      s['Line: Tax 3 Rate']='';
      s['Line: Tax 3 Price']='';
      s['Line: Fulfillment Service']='';
      s['Line: Variant Barcode']='';

      s['Refund: ID']='';
      s['Refund: Created At']='';
      s['Refund: Note']='';
      s['Refund: Restock']='';
      s['Refund: Restock Type']='';
      s['Refund: Restock Location']='';
      s['Refund: Send Receipt']='FALSE';
      s['Refund: Generate Transaction']='';

      s['Transaction: Kind']='';
      s['Transaction: Processed At']='';
      s['Transaction: Amount']='';
      s['Transaction: Currency']='';
      s['Transaction: Status']='';
      s['Transaction: Gateway']='';
      s['Transaction: Force Gateway']='';
      s['Transaction: Test']='';
      s['Transaction: Authorization']='';
      s['Transaction: Parent ID']='';

      s['Fulfillment: ID']='';
      s['Fulfillment: Status']='success';
      s['Fulfillment: Processed At']=processedAt;
      s['Fulfillment: Tracking Company']=shippingLabel||'';
      s['Fulfillment: Location']='';
      s['Fulfillment: Shipment Status']='delivered';
      s['Fulfillment: Tracking Number']=tracking;
      s['Fulfillment: Tracking URL']='';
      s['Fulfillment: Send Receipt']='FALSE';

      out.push(s);
    }

    updateProgress(i+1, sliceOrders.length);

    await delay(jitter());

    if ((i+1) % MID_COOL_EVERY === 0 && (i+1) < sliceOrders.length) {
      pushLog(`Mid cool-down…`);
      await delay(MID_COOL_MS);
    }

    if ((i+1) % HEAVY_COOL_EVERY === 0 && (i+1) < sliceOrders.length) {
      pushLog(`Heavy cool-down…`);
      await delay(HEAVY_COOL_MS);
    }
  }

  statusLine.textContent = `Orders: ${sliceOrders.length}/${sliceOrders.length} • Completed`;
  barInner.style.width = '100%';

  download(out, FILE_PREFIX);
  logBox.textContent += 'CSV export triggered.\n';
})();