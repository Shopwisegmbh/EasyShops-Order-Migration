(async () => {
  const FILE_PREFIX = 'orders_matrixify_extended_PATCH';
  const START_INDEX = 0;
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

  const allLinks = Array.from(document.querySelectorAll('a[title="Bestellung anzeigen"]'));
  const LIMIT = allLinks.length; // full run
  const anchors = allLinks.slice(START_INDEX, START_INDEX + LIMIT);

  // ---- UI Overlay bootstrap ----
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
  statusLine.textContent = `Orders: 0/${anchors.length} • Starting…`;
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
    const blob = new Blob(
      [toCsv(rows)],
      {type:'text/csv;charset='+(navigator.platform.match(/Win/i)?'windows-1252':'utf-8')}
    );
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

  const parsePhone = body => {
    const m = body.match(/Telefon:\s*([+()\d\s\-./]+)/i);
    if(!m) return '';
    let raw = m[1] || '';
    raw = raw.replace(/[^+\d]/g,'').trim();
    return raw ? `'`+raw : '';
  };

  const parseAddrBlock = doc => {
    const blk = (
      doc.querySelector('#payment_address400') ||
      doc.querySelector('td#payment_address400') ||
      document.querySelector('#payment_address400') ||
      document.createElement('div')
    ).innerText || '';

    const lines = T(blk).split('\n').map(T).filter(Boolean);

    const nameIdx = lines.findIndex(x=>/^(Herr|Frau)\b/i.test(x));
    const nameLine = nameIdx>=0 ? lines[nameIdx] : (lines[2]||'');
    const streetLine = nameIdx>=0
      ? (lines[nameIdx+1]||'')
      : (lines.find((x,i)=>i>2 && /\d/.test(x))||'');
    const zipCityLine = lines.find(x=>/^\d{3,6}\s+.+$/.test(x))||'';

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

    return { first, last, street: streetLine, zip, city };
  };

  const cleanupGateway = raw => {
    const base = (raw||'').split(/Transaktions-Nr|,|\n|\r|\/|  +/)[0] || '';
    const firstWord = base.trim().split(/\s+/)[0] || '';
    return firstWord || 'manual';
  };

  let out = [];

  for (let i=0; i<anchors.length; i++){
    updateBatchInfo(i);
    const a = anchors[i];
    const orderIdPreview = T(a.textContent||'');
    pushLog(`Start ${orderIdPreview}`);

    let html;
    try {
      html = await fetchWithRetry(a.href);
    } catch(err) {
      pushLog(`ERROR fetch ${orderIdPreview}: ${err}`);
      await delay(jitter());
      continue;
    }

    const doc = new DOMParser().parseFromString(html,'text/html');
    const body = T(doc.body.innerText||'');
    const processedAt = D(body);

    const addr = parseAddrBlock(doc);
    const email = extractEmail(doc);
    const phone = parsePhone(body);

    const vatRows = Array.from(
      body.matchAll(/Inkl\.\s*([\d.,]+)%\s*MwSt\s*von\s*CHF\s*([\d.,]+)\s*=\s*CHF\s*([\d.,]+)/gi)
    ).map(m=>({
      ratePct:Number(m[1].replace(',','.')),
      tax:F(m[3])
    }));

    const tax1 = vatRows[0]||null,
          tax2 = vatRows[1]||null,
          tax3 = vatRows[2]||null;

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

        const unitPrice=F(tds[2].innerText||'');
        const lineTotal=F(tds[4].innerText||'')||unitPrice*qty;

        if(title) items.push({title,sku,qty,unitPrice,lineTotal});
      }
    });

    let shippingLabel=''; let shippingAmount=0;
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
        shippingAmount = F((tds[tds.length-1]||row).innerText||'');
        if(shippingAmount>0) break;
      }
    }

    const zahlartMatch = body.match(/Zahlart:\s*([^\n]+)/);
    const rawGateway = zahlartMatch ? zahlartMatch[1] : '';
    const transactionGateway = cleanupGateway(rawGateway);

    const noteText=(body.match(/Bemerkungen[\s\S]*?\n([^\n]+)/i)||[])[1]||'';
    const tracking=(body.match(/\b(\d[\d\.\s-]{6,}\d)\b/)||[])[1]||'';
    const orderNo = T(doc.querySelector('.checkout_title400')?.textContent||a.textContent||'');

    const base={
      Name:orderNo,
      Command:'REPLACE',
      'Send Receipt':'FALSE',
      'Inventory Behaviour':'bypass',
      Number:orderNo,
      Phone:phone,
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
      'Source Identifier':orderNo,
      'Source URL':a.href,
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
      'Customer: Phone':phone,
      'Customer: First Name':addr.first,
      'Customer: Last Name':addr.last,
      'Customer: Note':'',
      'Customer: State':'enabled',
      'Customer: Tags':'legacy-import',
      'Billing: First Name':addr.first,
      'Billing: Last Name':addr.last,
      'Billing: Name':`${addr.first} ${addr.last}`.trim(),
      'Billing: Company':'',
      'Billing: Phone':phone,
      'Billing: Address 1':addr.street,
      'Billing: Address 2':'',
      'Billing: Zip':addr.zip,
      'Billing: City':addr.city,
      'Billing: Province':'',
      'Billing: Province Code':'',
      'Billing: Country':'Schweiz',
      'Billing: Country Code':'',
      'Shipping: First Name':addr.first,
      'Shipping: Last Name':addr.last,
      'Shipping: Name':`${addr.first} ${addr.last}`.trim(),
      'Shipping: Company':'',
      'Shipping: Phone':phone,
      'Shipping: Address 1':addr.street,
      'Shipping: Address 2':'',
      'Shipping: Zip':addr.zip,
      'Shipping: City':addr.city,
      'Shipping: Province':'',
      'Shipping: Province Code':'',
      'Shipping: Country':'Schweiz',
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
      r['Line: Product Handle']=it.title.toLowerCase()
        .replace(/[^a-z0-9]+/g,'-')
        .replace(/(^-|-$)/g,'');
      r['Line: Title']=it.title;
      r['Line: SKU']=it.sku;
      r['Line: Quantity']=it.qty;
      r['Line: Price']=fmtMoney(it.unitPrice);
      r['Line: Requires Shipping']='TRUE';
      r['Line: Taxable']='TRUE';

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

      out.push(r);
      firstRow=false;
    });

    if((shippingAmount||0)>0){
      const s={...base};
      s['Line: Type']='Shipping Line';
      s['Line: Title']=shippingLabel||'Shipping';
      s['Line: Price']=fmtMoney(shippingAmount);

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

      out.push(s);
    }

    updateProgress(i+1, anchors.length);

    // micro throttle
    await delay(jitter());

    // medium throttle
    if ((i+1) % MID_COOL_EVERY === 0 && (i+1) < anchors.length) {
      pushLog(`Mid cool-down…`);
      await delay(MID_COOL_MS);
    }

    // heavy throttle
    if ((i+1) % HEAVY_COOL_EVERY === 0 && (i+1) < anchors.length) {
      pushLog(`Heavy cool-down…`);
      await delay(HEAVY_COOL_MS);
    }
  }

  // Done
  statusLine.textContent = `Orders: ${anchors.length}/${anchors.length} • Completed`;
  barInner.style.width = '100%';

  download(out, FILE_PREFIX);
  pushLog('CSV export triggered.');
})();
