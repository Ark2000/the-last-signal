from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from shutil import copyfile, rmtree
out = Path('../outputs')
copyfile('Report.md', out / 'Technical Report.md')
copyfile('dist/The Last Signal.html', out / 'The Last Signal.html')
source = out / 'The Last Signal - Source.zip'
with ZipFile(source, 'w', ZIP_DEFLATED, compresslevel=9) as archive:
    for item in ['README.md', 'Report.md', 'licenses.txt', 'build.cjs', 'package.json', 'package-lock.json', 'voice.ps1', '.gitignore']:
        archive.write(item, item)
    for folder in ('src', 'assets'):
        for f in sorted(Path(folder).glob('*')):
            if f.name == 'preview.js':
                continue
            archive.write(f, f.as_posix())
    for f in ['bot.js', 'run.cjs', 'reach.cjs', 'reach2.cjs', 'smoke.cjs', 'shots.cjs', 'debug.cjs', 'physcheck.cjs', 'i18ncheck.cjs', 'ui.cjs', 'tiers.cjs', 'scenes.json', 'scenes3.json', 'baseline-v2.json', 'results-v3.json']:
        archive.write('sim/' + f, 'sim/' + f)
    for f, key in [('03-south-corridor', 'Corridor'), ('07-creature', 'Creature'), ('08-locker', 'Locker'), ('06-hub-powered', 'Atrium powered'), ('rooms', 'Rooms'), ('smoke-map', 'Field log'), ('v4-door', 'Door lights'), ('v4-cabinet', 'Supply cabinet'), ('v4-drawer', 'Filing drawers'), ('v4-chinese', 'Chinese'), ('v4-phone', 'Phone touch controls')]:
        archive.write('shots/' + f + '.png', 'screenshots/' + key + '.png')
with ZipFile(source, 'r') as archive:
    assert archive.testzip() is None
    assert len([n for n in archive.namelist() if n.endswith('.mp3')]) == 15
    print('Verified ZIP', len(archive.namelist()), 'entries')
    rmtree('rebuild', ignore_errors=True)
    archive.extractall('rebuild')
