// DriveApp mínimo para el servidor local y los tests. Guarda todo en un objeto plano
// ({seq, files, folders}) para poder persistirlo en .dev-state.json bajo la clave DRIVE.
function makeDriveApp(data, onChange) {
  data.seq = data.seq || 0; data.files = data.files || {}; data.folders = data.folders || {};
  const changed = () => { if (onChange) onChange(); };
  const iterator = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
  const fileObj = id => {
    const f = data.files[id];
    return {
      getId: () => id,
      getName: () => f.name,
      getBlob: () => ({ getDataAsString: () => f.content }),
      setContent: content => { f.content = String(content); changed(); },
      getDateCreated: () => new Date(f.created),
      isTrashed: () => !!f.trashed,
      setTrashed: value => { f.trashed = !!value; changed(); }
    };
  };
  const create = (name, content, mime, parent) => {
    const id = 'file' + (++data.seq);
    data.files[id] = { name: String(name), content: String(content), mime: mime || '', parent: parent || null, created: Date.now() + data.seq, trashed: false };
    changed();
    return fileObj(id);
  };
  const folderObj = id => ({
    getId: () => id,
    getName: () => data.folders[id].name,
    createFile: (name, content, mime) => create(name, content, mime, id),
    getFiles: () => iterator(Object.keys(data.files).filter(k => data.files[k].parent === id).map(fileObj))
  });
  return {
    createFile: (name, content, mime) => create(name, content, mime, null),
    getFileById: id => { if (!data.files[id]) throw new Error('No se encontró el archivo ' + id); return fileObj(id); },
    getFolderById: id => { if (!data.folders[id]) throw new Error('No se encontró la carpeta ' + id); return folderObj(id); },
    getFoldersByName: name => iterator(Object.keys(data.folders).filter(k => data.folders[k].name === name).map(folderObj)),
    createFolder: name => { const id = 'folder' + (++data.seq); data.folders[id] = { name: String(name) }; changed(); return folderObj(id); }
  };
}

// Devuelve el JSON del estado de juego guardado en un store local (Drive simulado o, si es antiguo, STATE).
function stateJsonFromStore(raw) {
  const id = raw && raw.STATE_FILE_ID;
  const file = id && raw.DRIVE && raw.DRIVE.files && raw.DRIVE.files[id];
  return file ? file.content : ((raw && raw.STATE) || null);
}

module.exports = { makeDriveApp, stateJsonFromStore };
