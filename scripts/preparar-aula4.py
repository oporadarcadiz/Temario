"""Generate Aula 4 from approved Aula 2 implementation; no private bank, no deploy."""
from pathlib import Path
import shutil,re,json
root=Path(__file__).resolve().parents[1]
a2=root/'web/aulas/subalterno'; a4=root/'web/aulas/tag'
if a4.exists() and any(a4.iterdir()):raise SystemExit('Aula 4 already exists; edit its modules, do not overwrite.')
a4.mkdir(parents=True,exist_ok=True)
files=['index.html','aula2-client.js','aula2-theme.css','aula2-ux-20261223.css','aula2-ux-20261223.js','fichas-ux-20261223.css','solicitud-acceso.html','revision-solicitudes.html','revision-solicitudes.js','aula2-app-20261224.js','aula2-manifest-20261224.webmanifest','tests-por-temas/index.html','tests-por-temas/app.js','tests-por-temas/styles.css','tests-por-temas/entrenador-radar-comentarios-aprobados.json','tests-aleatorios/index.html','tests-aleatorios/ficha2-secure.js','simulacros/index.html','simulacros/simulacros.css','simulacros/simulacros.js','mis-errores/index.html','mis-errores/detalle-pedagogico-v1.css','mis-errores/detalle-pedagogico-v1.js','mis-errores/styles.css','mis-errores/app.js']
def text4(s):
 return (s.replace('/aulas/subalterno','/aulas/tag').replace('Subalterno y Conserje','Técnico/a de Administración General (TAG A1)').replace('Subalterno Cádiz','TAG · Diputación de Cádiz').replace('Subalterno','TAG').replace('subalterno','tag').replace('Aula 2','Aula 4').replace('aula2','aula4').replace('1.150','1.305').replace('1150','1305').replace('10 temas','35 temas').replace('oporadar.f3.v1','oporadar.aula4.f3.v1').replace('tema1-venta.html','estudiar.html').replace('Todavía no tengo el libro','Ver zona de estudio').replace('MADRE QA','servidor').replace('MADRE (Supabase)','servidor (Supabase)').replace('contra MADRE','contra el catálogo').replace('MADRE','servidor'))
for f in files:
 out=a4/f.replace('aula2','aula4');out.parent.mkdir(parents=True,exist_ok=True)
 # Generic trainer copy only: comments not tied to the Subalterno editorial bank. Replace with neutral messages.
 if f.endswith('entrenador-radar-comentarios-aprobados.json'):
  # preserve existing generic schema, not the content of other book
  j=json.loads((a2/f).read_text())
  # source already generic approved comments; check below via static scan and do not rewrite content semantically
  s=text4(json.dumps(j,ensure_ascii=False))
 else:s=text4((a2/f).read_text())
 # Separate shared identity from independent entitlements. Copy an existing auth token only if validated by the A4 API later.
 if f=='aula2-client.js':
  # auth token key is per aula; existing session can be used without issuing new credentials
  s=s.replace("localStorage.getItem(TOKEN_KEY) || ''", "localStorage.getItem(TOKEN_KEY) || localStorage.getItem('aula2_access_token') || ''",1)
  # Do not silently restore token after user signs out from A4; explicit login is sufficient.
  s=s.replace("if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);", "if (t) { localStorage.setItem(TOKEN_KEY, t); localStorage.removeItem('aula4_signed_out'); } else { localStorage.removeItem(TOKEN_KEY); localStorage.setItem('aula4_signed_out','1'); }")
  s=s.replace("localStorage.getItem(TOKEN_KEY) || localStorage.getItem('aula2_access_token') || ''","localStorage.getItem(TOKEN_KEY) || (localStorage.getItem('aula4_signed_out') ? '' : localStorage.getItem('aula2_access_token')) || ''")
 # Keep individual client token readers consistent without falling back after signout:
 if f in ['solicitud-acceso.html','revision-solicitudes.js','tests-aleatorios/ficha2-secure.js']:
  s=s.replace("localStorage.getItem('aula4_access_token')||''","localStorage.getItem('aula4_access_token')||(localStorage.getItem('aula4_signed_out')?'':localStorage.getItem('aula2_access_token'))||''")
  s=s.replace("localStorage.getItem('aula4_access_token') || ''","localStorage.getItem('aula4_access_token') || (localStorage.getItem('aula4_signed_out')?'':localStorage.getItem('aula2_access_token')) || ''")
  s=s.replace("localStorage.removeItem('aula4_access_token');","localStorage.removeItem('aula4_access_token');localStorage.setItem('aula4_signed_out','1');")
 # Real exam rules, practice variants 20 / 40 / 50; 50 is official duration 60.
 if f=='simulacros/index.html':
  s=s.replace('una pregunta por minuto y corrección al terminar.','50 preguntas en 60 minutos, con penalización de 0,25 por error; puedes entrenar con sesiones más cortas.')
  s=s.replace('value="60"><span><strong>60 preguntas</strong><small>60 minutos · Práctica completa','value="50"><span><strong>50 preguntas</strong><small>60 minutos · Formato de convocatoria')
  s=s.replace('Orientativa, en % de aciertos','Aciertos menos 0,25 por error').replace('La nota es orientativa y no sustituye al baremo oficial.','Simulación de las bases: 50 preguntas, 60 minutos, cada error resta 0,25. El resultado es orientativo.')
 if f=='simulacros/simulacros.js':
  s=s.replace('duracionMinutos:n','duracionMinutos:n===50?60:n').replace('${qte()} minutos','${qte()===50?60:qte()} minutos')
  s=s.replace('Sin penalización aplicada; calificación de práctica.','Puntuación orientativa, aciertos menos 0,25 por error.')
 # distinct palette: global base tokens replaced, keeping semantic good/error status colors.
 for a,b in [('#10243A','#123D44'),('#10243a','#123D44'),('#F7FAFB','#F7F1E5'),('#f7fafb','#F7F1E5'),('#0f2a40','#123D44'),('#0E253D','#123D44'),('#d8b15d','#C59D4B')]:s=s.replace(a,b)
 if f=='index.html':
  s=s.replace('Aula del Libro Test de TAG','Aula 4 · TAG A1').replace('Entrena las 1.305 preguntas del libro y repasa con seis modalidades.','Diputación de Cádiz · 35 temas del programa oficial. Entrena 1.305 preguntas y repasa con seis modalidades.')
  s=s.replace('TU LIBRO · TU ENTRENAMIENTO','TÉCNICO/A DE ADMINISTRACIÓN GENERAL · A1')
  s=s.replace('Confirma tu correo, adjunta el justificante de Amazon y te avisaremos cuando revisemos tu solicitud.','Confirma tu correo y adjunta el justificante de Amazon. Puedes consultar el estado de la solicitud desde esta aula.')
 if f=='revision-solicitudes.html':
  # Stats in Aula 2 are for another book; no reuse of counters here.
  pass
 if f.endswith('.html'):
  rel='../' if '/' in f else ''
  s=s.replace('</head>',f'<link rel="stylesheet" href="{rel}aula4-identidad.css"></head>')
 out.write_text(s)
# Embedded official logo, private bank + fixture exclusion.
for f in ['assets/marca-faro-dorado.jpg','simulacros/marca-faro-dorado.jpg']:
 out=a4/f;out.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(a2/f,out)
# Versioned scripts referenced by the approved UI.
for f in ['tests-por-temas/app.js','tests-aleatorios/ficha2-secure.js','simulacros/simulacros.js','mis-errores/detalle-pedagogico-v1.js']:
 q=a4/f;dest=q.with_name(q.stem.replace('-v1','')+'-ux20261223.js');shutil.copy2(q,dest)
