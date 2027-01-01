import {resolve} from 'node:path'
export default {root:'ui',build:{outDir:'../dist',emptyOutDir:true,rollupOptions:{input:{main:resolve('ui/index.html'),popup:resolve('ui/popup.html')}}}}
