import {test}from'node:test';import assert from'node:assert/strict';
import{requestProjectPicker,openFolderProject}from'./native-project-routing.mjs';import{createTabs}from'./tabs.mjs';import{createPagePresentation}from'./page-presentation.mjs';

function recoveringWindow(){
 const views=new Map([['startup-access',{hint:true}]]),events=[],tabs=createTabs({newId:()=>`tab-${tabs.list().length+1}`});let permitted=false;
 const pages=createPagePresentation({fallback:'home',prepare(id){events.push(`prepare:${id}`);const view={webContents:{isDestroyed:()=>false,send:channel=>events.push(`send:${id}:${channel}`)}};views.set(id,view);return{view,ready:permitted?Promise.resolve():Promise.reject(new Error('navigation timed out while waiting for system confirmation'))};},present(id){events.push(`present:${id}`);views.delete('startup-access');},discard(id){events.push(`discard:${id}`);views.delete(id);},onError:()=>{}});
 const active=()=>views.get(pages.currentId()??tabs.activeId()??'home')?.webContents;
 return{views,events,tabs,pages,active,permit:()=>{permitted=true;}};
}

test('File New Tab retries HOME after both project and HOME navigation timed out and were discarded',async()=>{
 const f=recoveringWindow(),tab=f.tabs.open({projectId:'existing-project'});assert.equal(await f.pages.show(tab.id),false);assert.equal(f.views.has(tab.id),false);assert.equal(f.views.has('home'),false);assert.equal(f.views.has('startup-access'),true);
 f.permit();assert.equal(await requestProjectPicker({contents:f.active(),showHome:()=>f.pages.show('home')}),true);
 assert.equal(f.pages.currentId(),'home');assert.equal(f.views.has('startup-access'),false);assert.equal(f.events.filter(e=>e==='prepare:home').length,2,'retry creates a new HOME renderer after the failed one was removed');assert.equal(f.tabs.list()[0].projectId,'existing-project','recovery keeps the existing project tabs');
});

test('File Open Project opens the native tab directly even when /api/open already notified a browser page',async()=>{
 const f=recoveringWindow(),tab=f.tabs.open({projectId:'existing-project'});await f.pages.show(tab.id);f.permit();const requested=[];let shown,focused=0;
 const opened=await openFolderProject('/Volumes/footage/My project',{openFolder:async folder=>{requested.push(folder);return{project:{id:'existing-project'},url:'/projects/existing-project',pages:1};},newTab:id=>{const target=f.tabs.open({projectId:id});shown=f.pages.show(target.id);},focus:()=>{focused++;}});
 assert.equal(opened,'existing-project');assert.deepEqual(requested,['/Volumes/footage/My project']);assert.equal(await shown,true);assert.equal(f.pages.currentId(),tab.id);assert.equal(f.tabs.list().length,1,'an existing project is reused without creating duplicate tabs');assert.equal(f.events.filter(e=>e===`prepare:${tab.id}`).length,2);assert.equal(f.views.has('startup-access'),false);assert.equal(focused,1);
});

test('a live editor receives the picker command once; destroyed or closing renderers route through HOME',async()=>{
 let sends=0,retries=0;const showHome=()=>{retries++;return true;};
 assert.equal(await requestProjectPicker({contents:{isDestroyed:()=>false,send:channel=>{assert.equal(channel,'desktop:tabs:pick');sends++;}},showHome}),true);assert.equal(sends,1);assert.equal(retries,0,'send returning undefined does not accidentally run the fallback');
 await requestProjectPicker({contents:{isDestroyed:()=>true,send:()=>assert.fail('destroyed renderer')},showHome});
 await requestProjectPicker({contents:{isDestroyed:()=>false,send:()=>{throw new Error('renderer closed');}},showHome});assert.equal(retries,2);
});

test('cancelled, rejected or malformed folder results do not open a tab or focus an unrelated project',async()=>{
 let opened=0,focused=0,calls=0;const routing={openFolder:async()=>{calls++;return{};},newTab:()=>opened++,focus:()=>focused++};
 assert.equal(await openFolderProject(null,routing),null);assert.equal(calls,0);
 await assert.rejects(openFolderProject('/folder',routing),/project ID/);
 await assert.rejects(openFolderProject('/folder',{...routing,openFolder:async()=>{throw new Error('folder access denied');}}),/access denied/);assert.equal(opened,0);assert.equal(focused,0);
});
