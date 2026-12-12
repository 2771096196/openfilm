/** Native menu routes must work even when a failed renderer has been discarded. No Electron dependency. */
export function requestProjectPicker({contents,showHome}) {
  if(contents&&!contents.isDestroyed?.()){
    try{contents.send('desktop:tabs:pick');return Promise.resolve(true);}catch{/* A renderer can close between the liveness check and send. */}
  }
  // Preparing HOME again also recreates a page removed after a navigation/keychain timeout.
  return Promise.resolve(showHome());
}

/** /api/open may notify an existing browser instead of this native window: route the returned project ourselves. */
export async function openFolderProject(folder,{openFolder,newTab,focus}) {
  if(!folder)return null;
  const reply=await openFolder(folder),id=reply?.project?.id;
  if(typeof id!=='string'||!id.trim())throw new Error('Studio did not return the opened project ID. Please retry Open Project.');
  newTab(id);focus();return id;
}
