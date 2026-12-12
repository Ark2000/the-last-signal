const fs=require('fs'),{chromium}=require('playwright-core'),{pathToFileURL}=require('url')
const code=fs.readFileSync('src/main.js','utf8').replace("import {puzzle} from './puzzles.js'","")+ `
function event(){}
function locked(d){return false}
function hidden(){return false}
function task(){return 'test'}
window.snap=async(x,z,yaw=0,pitch=-.08,flash=true)=>{
await document.fonts.load('32px Barlow')
init()
menu.hidden=true;modal.hidden=true
p={x,z,yaw,pitch,y:1.62,bob:0,pace:0,flash,stage:2}
for(let d of world.doors)d.open=true
world.tick(1,p,0,locked,hidden)
fx={stress:0,pulse:0,tilt:0}
engine.render(p,0,.1,world,fx)
return world.nodes.length
}
`
fs.writeFileSync('src/preview.js',code)
eval(fs.readFileSync('build.cjs','utf8').replaceAll('src/main.js','src/preview.js').replace('The Last Signal.html','preview.html'))
;(async()=>{
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});try{
const p=await b.newPage({viewport:{width:1366,height:768}})
p.on('pageerror',console.error);p.on('console',m=>console.log(m.text().slice(0,2000)))
await p.goto(pathToFileURL(process.cwd()+'/dist/preview.html').href);await p.waitForTimeout(600)
await p.screenshot({path:'menu.png'})
for(let [i,coords] of [[0,7.63,0,-.065],[0,-2.1,0,0,false],[4,-10,-Math.PI/2],[0,-15,0,-.1]].entries()){
console.log(await p.evaluate(a=>window.snap(...a),coords))
await p.screenshot({path:'test'+i+'.png'})
}
}finally{await b.close()}
})()
