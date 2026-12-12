Add-Type -AssemblyName System.Speech
$sp=New-Object System.Speech.Synthesis.SpeechSynthesizer
$sp.SelectVoice('Microsoft Zira Desktop')
$sp.Rate=-2
$clips=@{
west="We moved all six beds into the ward. This morning there were twelve. The new ones are on the ceiling."
east="June, I still have the little blue box. The one we buried at the foot of the apple tree. Please take me home."
bed="Emergency call from the recovery ward. This is June Vale. The thing in my bed has my voice. What do I sound like now?"

wake="Patient six. If you can hear me, pick up your badge."
badge="The surface lift is out of service. Check the stores for a ceramic link."
cross="If it turns its head, keep your light on its face."
power="Bus online. Six patients present. Seven heartbeats."
radio="June, it's me. I can hear you through the walls. One. Nine. Zero. Four. Open the door."
archive="We did not record a voice. We gave it one."
lab="Voice print accepted. Welcome back, June."
isolation="Isolation empty. You may now remove the restraints."
return="June, come back. Please. Please let me go home."
run="Surface lift unlocked. Run. Do not look back."
send="We have your signal. How many of you are down there?"
cut="Patient six discharged. Good night, June."
}
foreach($id in $clips.Keys){
$sp.SetOutputToWaveFile((Join-Path (Get-Location) 'temp.wav'))
$sp.Speak($clips[$id])
$sp.SetOutputToNull()
ffmpeg -y -loglevel error -i temp.wav -af 'asetrate=21100,aresample=22050,highpass=f=400,lowpass=f=3150,acompressor=threshold=0.08:ratio=4:attack=6:release=60:makeup=3' -ac 1 -ar 22050 -b:a 48k "assets/$id.mp3"
}
$sp.Dispose()
Get-ChildItem assets/*.mp3
