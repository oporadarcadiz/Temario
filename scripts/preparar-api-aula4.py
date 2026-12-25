"""Generate TAG route from validated backend. Deliberately separate namespace, shared auth/admin."""
from pathlib import Path
p=Path(__file__).resolve().parents[1]
s=(p/'functions/aulas/subalterno/api/[[path]].js').read_text()
s=s.replace('subalterno','tag').replace('Aula 2','Aula 4').replace('aula2','aula4').replace('AULA2','AULA4').replace('1.150','1.305').replace('1150','1305')
# Existing administrator roster is the trusted common role. Do not copy users or grant purchase access.
s=s.replace('aula4_administrador','aula2_administrador')
# Shared auth rate limits: one Supabase Auth and common throttling for OTP, independent test limits.
s=s.replace("const clave = env(ctx, 'AULA4_RATE_LIMIT_KEY') || env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');","const authLimit=['otp_ip','otp_email','verify_ip'].includes(clase);\n  const clave = env(ctx, authLimit?'AULA2_RATE_LIMIT_KEY':'AULA4_RATE_LIMIT_KEY') || env(ctx, 'SUPABASE_SERVICE_ROLE_KEY');")
s=s.replace("enc.encode('oporadarcadiz:aula4:rate:v1:'+clase+':'+sujeto)","enc.encode('oporadarcadiz:'+(authLimit?'aula2':'aula4')+':rate:v1:'+clase+':'+sujeto)")
s=s.replace("sbRpc(ctx,'aula4_consumir_limite'","sbRpc(ctx,authLimit?'aula2_consumir_limite':'aula4_consumir_limite'")
# Fail closed until SQL, editorial review, and explicit activation. No preview OTPs against production.
s=s.replace("if (method === 'GET' && p === '/health') return ok({ estado: 'ok' });","if (method === 'GET' && p === '/health') return ok({ estado: env(ctx,'AULA4_ENABLED')==='1'?'ok':'preparacion', aula:4 });\n  if(env(ctx,'AULA4_ENABLED')!=='1') throw err(503,'AULA_EN_PREPARACION','Aula 4 está en preparación. Aún no se admiten solicitudes.');")
# Only approved content (not draft or pending verification), exact count & structural guards.
s=s.replace("?select=*&order=id.asc&limit=1000&offset=", "?select=*&estado=eq.APROBADA&order=id.asc&limit=1000&offset=")
s=s.replace("if (filas.length !== 1305)","if (filas.length !== 1305 || new Set(filas.map(q=>q.id)).size!==1305 || filas.some(q=>!/^TAG-[A-Za-z0-9._-]+$/.test(q.id)||!Number.isInteger(q.tema_id)||q.tema_id<1||q.tema_id>35||![q.a,q.b,q.c,q.d].every(v=>typeof v==='string'&&v.trim())||!['A','B','C','D'].includes(q.correcta)))")
# Label official only definitive, not editorial or provisional.
s=s.replace("/OFICIAL/i.test(String(q.origen))", "String(q.origen)==='OFICIAL_DEFINITIVA'")
# Explicit 35 topic whitelist and official 50 / 60 simulation. Invalid user selection fails closed.
s=s.replace("const cantidad = Math.max(1, Math.min(60, Number(body.cantidad || 10) | 0));","if(temas.some(t=>!Number.isInteger(t)||t<1||t>35)) throw err(400,'TEMA_NO_VALIDO','Tema no válido.');\n  const cantidad = Math.max(1, Math.min(60, Number(body.cantidad || 10) | 0));")
s=s.replace("const duracion = Math.max(1, Math.min(60, Number(body.duracionMinutos || cantidad) | 0));","const duracion = modo==='simulacro' && cantidad===50 ? 60 : Math.max(1, Math.min(60, Number(body.duracionMinutos || cantidad) | 0));")
# Do not read Subalterno sample or clicks counters.
a=s.index("  if (p === '/admin/muestra-descargas')")
b=s.index("  if (p === '/admin/resumen'",a)
s=s[:a]+s[b:]
# F5 and F6 derive from same approved bank and its validated explanations; paginate by theme and omit answers in these search results.
a=s.index("  if (method === 'GET' && ['/aula/te-explicamos','/aula/normativa'].includes(p))")
b=s.index("  // La solicitud y estado",a)
s=s[:a]+'''  if (method === 'GET' && ['/aula/te-explicamos','/aula/normativa'].includes(p)) {
    const u = await requireActiva(ctx, req);
    const tema=Number(url.searchParams.get('tema'));
    if(!Number.isInteger(tema)||tema<1||tema>35) throw err(400,'TEMA_NO_VALIDO','Selecciona un tema.');
    await consumirLimite(ctx,'catalogo',u.userId);
    await cargarBanco(ctx);
    const preguntas=CATALOGO.filter(q=>q.tema_id===tema);
    const explicaciones=await explicacionesPorUid(ctx,preguntas.map(q=>q.id));
    const items=preguntas.map(q=>{
      const e=explicaciones.get(q.id);
      if(!e)return null;
      return {id:q.id,tema:tema,numero:q.ref,referencia:e.referencia_normativa||'',explicacion:e.explicacion||''};
    }).filter(Boolean);
    if(p==='/aula/normativa'){
      const refs=[...new Set(items.map(x=>x.referencia).filter(Boolean))].sort();
      return ok({tema, referencias:refs});
    }
    return ok({tema,items});
  }

'''+s[b:]
# Official scoring is authoritative and does not expose keys early.
s=s.replace("const resumen = resumenDe(intentos);","const resumen = resumenDe(intentos);\n      if(s.modo==='simulacro'){resumen.puntosTAG=Number((resumen.aciertos-0.25*resumen.errores).toFixed(2));resumen.aptoTAG=resumen.total===50?resumen.puntosTAG>=25:null;}")
s=s.replace("reglas: { nota: `Nota de práctica ${resumen.nota} sobre 10. No sustituye al baremo oficial.` }","reglas: { nota: s.modo==='simulacro' ? `Puntuación TAG: ${resumen.puntosTAG} de ${resumen.total}. Cada error resta 0,25. ${resumen.aptoTAG===null?'Práctica parcial.':resumen.aptoTAG?'Umbral de práctica superado.':'Por debajo de 25 puntos.'}` : `Nota de práctica ${resumen.nota} sobre 10.` }")
dest=p/'functions/aulas/tag/api/[[path]].js';
if dest.exists():raise SystemExit('Aula 4 already exists; edit its route, do not overwrite.')
dest.parent.mkdir(parents=True,exist_ok=True);dest.write_text(s)
