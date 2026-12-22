import re, glob, csv, sys, unicodedata
MES = {'ENERO':1,'FEBRERO':2,'MARZO':3,'ABRIL':4,'MAYO':5,'JUNIO':6,'JULIO':7,'AGOSTO':8,'SETIEMBRE':9,'SEPTIEMBRE':9,'OCTUBRE':10,'NOVIEMBRE':11,'DICIEMBRE':12}
NUM = r'-?\d[\d,]*\.\d{2}'
def nums(s): return [float(x.replace(',', '')) for x in re.findall(NUM, s)]
def norm(s): return unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().upper()

def clasif(det):
    d = norm(det).strip()
    if re.search(r'\bBANC', d) or d in ('DEPOSITO', 'DEPOSITO BANCO'): return 'Depósito de caja al banco', 'traspaso'
    if 'YAPE' in d or 'PLIN' in d or re.search(r'TARJETA', d): return 'Yape o tarjeta registrado como efectivo', 'banco'
    if 'DOLAR' in d: return 'Cobro en dólares', 'dolares'
    if 'FACTURA' in d or 'BOLETA' in d or re.search(r'\bGUIAS?\b', d): return 'Factura por cobrar', 'factura'
    if re.search(r'DSCTO|DESC|VUELTO|DEVOL|^G-?\d', d): return 'Descuentos y devoluciones', 'gasto'
    if re.search(r'MENU|ALMUERZO|DESAYUNO|REFRESC|GASEOSA|COMIDA|PAN\b|CENA', d): return 'Alimentación del personal', 'gasto'
    if re.search(r'\bGAS\b', d): return 'Gas', 'gasto'
    if re.search(r'\bLUZ\b', d): return 'Luz', 'gasto'
    if re.search(r'\bAGUA\b', d): return 'Agua', 'gasto'
    if re.search(r'CABLE|INTERNET', d): return 'Cable e internet', 'gasto'
    if re.search(r'LEJIA|SUAVIZ|JABON|DETERG|GUANTE|QUITAMANCH|ACE\b|SAPOLIO|ALCOHOL', d): return 'Insumos de lavado', 'gasto'
    if re.search(r'VIGILAN', d): return 'Vigilancia', 'gasto'
    if re.search(r'BOLSA|GANCHO|CINTA|PAPEL|UTILES|LAPICERO|PLUMON|ETIQUET|EMBALA', d): return 'Útiles y embalaje', 'gasto'
    if re.search(r'COSTUR|CIERRE|BASTA', d): return 'Costura', 'gasto'
    if re.search(r'AVISO|PUBLIC', d): return 'Publicidad', 'gasto'
    if re.search(r'FOCO|REPAR|ARREGL|MANTEN|TECNICO|GASFIT|ELECTRIC', d): return 'Mantenimiento y repuestos', 'gasto'
    if re.search(r'MOVIL|TAXI|PASAJE|COMBUST|GASOLIN', d): return 'Movilidad y combustible', 'gasto'
    if re.search(r'FALTA|FALTANTE', d): return 'Faltante de caja', 'gasto'
    if re.search(r'PLANCH|DESCARG|DOMINGO|PAGO|SEÑORA|SRA', d): return 'Pagos a personas sin comprobante', 'gasto'
    return 'Sin detalle', 'gasto'

def parse(path):
    T = open(path, encoding='utf-8').read().splitlines()
    local = T[2].strip()
    m = re.search(r',\s*(\d+) DE (\w+) DE (\d{4})', norm(' '.join(T[:6])))
    fecha = f'{m.group(3)}-{MES[m.group(2)]:02d}-{int(m.group(1)):02d}'
    r = dict(fecha=fecha, local=local, saldo_inicial=0, ef=0, tar=0, egr=0, saldo_final_ef=0, cobranzas_ant=0, cobranzas_ant_tar=0, liquidaciones=0, ajuste=0, saldo_final_tar=0, os_reg=None, os_pag=None, os_ent=None, os_anu=None, monto_reg=None, monto_pag=None, monto_ent=None, n_ord=0)
    gastos = []; ordenes = []; zona = 'ing'
    for i, l in enumerate(T):
        s = l.strip()
        if s.startswith('SALDO INICIAL'): r['saldo_inicial'] = (nums(s) or [0])[0]
        elif s.startswith('TOTAL INGRESO'):
            n = nums(s); r['ef'] = n[0] if n else 0; r['tar'] = n[1] if len(n) > 1 else 0; zona = 'egr'
        elif s.startswith('TOTAL EGRESO'): r['egr'] = abs((nums(s) or [0])[0]); zona = 'fin'
        elif s.startswith('TOTAL COBRANZAS'):
            n = nums(s); r['cobranzas_ant'] = n[0] if n else 0; r['cobranzas_ant_tar'] = n[1] if len(n) > 1 else 0; zona = 'fin'
        elif s.startswith('TOTAL LIQUIDACIONES'): r['liquidaciones'] = (nums(s) or [0])[0]; zona = 'fin'
        elif s.startswith('AJUSTE'): r['ajuste'] = (nums(s) or [0])[0]; zona = 'fin'
        elif s.startswith('SALDO FINAL'):
            n = nums(s); r['saldo_final_ef'] = n[0] if n else 0; r['saldo_final_tar'] = n[1] if len(n) > 1 else 0
        elif s.startswith('ORD. SERV.') and i + 3 < len(T):
            cnt = re.findall(r'\b\d+\b', T[i + 3]); mon = nums(T[i + 4]) if i + 4 < len(T) else []
            if len(cnt) >= 5: r['os_reg'], r['os_pag'], r['os_ent'], r['os_anu'] = map(int, cnt[:4])
            if len(mon) >= 3: r['monto_reg'], r['monto_pag'], r['monto_ent'] = mon[:3]
        elif zona == 'ing' and s.startswith('Ord. Serv.'):
            r['n_ord'] += 1
            mm = re.match(r'Ord\. Serv\. (\d+)\s+(.*?)\s+(' + NUM + r')(?:\s+(' + NUM + r'))?\s+(\S.*)?$', s)
            if mm:
                ordenes.append(dict(fecha=fecha, local=local, orden=mm.group(1), cliente=mm.group(2).strip(), efectivo=float(mm.group(3).replace(',', '')), tarjeta=float((mm.group(4) or '0').replace(',', ''))))
        elif zona == 'egr' and s and nums(s) and not s.startswith('TOTAL'):
            mm = re.match(r'(.*?)\s{2,}(.*?)\s+(' + NUM + r')\s*(.*)$', s)
            if mm:
                det = mm.group(2).strip(); cat, kind = clasif(det)
                gastos.append(dict(fecha=fecha, local=local, motivo=mm.group(1).strip(), detalle=det, monto=float(mm.group(3).replace(',', '')), categoria=cat, tratamiento=kind))
    # chequeo
    r['check_ord'] = round(sum(o['efectivo'] for o in ordenes), 2) == round(r['ef'], 2) and round(sum(o['tarjeta'] for o in ordenes), 2) == round(r['tar'], 2)
    r['check_gas'] = round(sum(g['monto'] for g in gastos), 2) == round(r['egr'], 2)
    r['check_saldo'] = round(r['saldo_inicial'] + r['ef'] - r['egr'] + r['cobranzas_ant'] + r['liquidaciones'] + r['ajuste'], 2) == round(r['saldo_final_ef'], 2)
    return r, gastos, ordenes

C, G, O = [], [], []
for f in sorted(glob.glob('*.txt')):
    r, g, o = parse(f); r['archivo'] = f; C.append(r); G += g; O += o
C.sort(key=lambda x: (x['fecha'], x['local']))
seen = {}
for r in C: seen.setdefault((r['fecha'], r['local']), []).append(r)
dups = {k: v for k, v in seen.items() if len(v) > 1}
print('cierres', len(C), 'unicos', len(seen), 'dups', list(dups))
for r in C:
    if not (r['check_ord'] and r['check_gas'] and r['check_saldo']): print('CHECK', r['fecha'], r['local'], r['check_ord'], r['check_gas'], r['check_saldo'], r['ef'], r['tar'], r['egr'])
with open('cierres_dic.csv', 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=list(C[0].keys())); w.writeheader(); w.writerows(C)
with open('gastos_dic.csv', 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=list(G[0].keys())); w.writeheader(); w.writerows(G)
with open('ordenes_dic.csv', 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=list(O[0].keys())); w.writeheader(); w.writerows(O)
from collections import Counter
print(Counter((g['categoria']) for g in G))
for g in G:
    if g['categoria'] == 'Sin detalle': print('  SD', g['fecha'], g['local'], g['detalle'], g['monto'])
for loc in ('La Mar', 'Bolivar'):
    L = [r for r in C if r['local'] == loc]
    print(loc, len(L), 'ef', round(sum(r['ef'] for r in L), 2), 'tar', round(sum(r['tar'] for r in L), 2), 'egr', round(sum(r['egr'] for r in L), 2))
