from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from shutil import copyfile
out=Path('../outputs')
copyfile('Report.md',out/'Technical Report.md')
source=out/'The Last Signal - Source.zip'
with ZipFile(source,'w',ZIP_DEFLATED,compresslevel=9) as archive:
 for item in ['README.md','Report.md','licenses.txt','build.cjs','package.json','package-lock.json','voice.ps1','checks.cjs','polish.cjs','journey.cjs']:
  archive.write(item,item)
 for folder in ('src','assets'):
  for f in sorted(Path(folder).glob('*')):
   if f.name=='preview.js': continue
   archive.write(f,f.as_posix())
 for f,key in [('title-final','Menu'),('opening-final','Ward'),('qa-radio','Relay')]:
  archive.write(f+'.png','screenshots/'+key+'.png')
 for f,key in [('1-glimpse-edge','Sighting'),('5-cascade-dark','Cascade'),('4-lift-doors','Lift')]:
  archive.write('polish-shots/'+f+'.png','screenshots/'+key+'.png')
with ZipFile(source,'r') as archive:
 assert archive.testzip() is None
 assert len([n for n in archive.namelist() if n.endswith('.mp3')])==15
 print('Verified ZIP',len(archive.namelist()),'entries')
 archive.extractall('rebuild')

