import { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor'
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'
import { configureMonacoYaml } from 'monaco-yaml'
import yamlWorker from './yaml.worker?worker'

let configured = false

export function setupMonaco(): void {
  if (configured) return
  configured = true

  self.MonacoEnvironment = {
    getWorker(_workerId, label) {
      if (label === 'json') return new jsonWorker()
      // Without its own worker, YAML validation, hover and completion fail silently
      // ("Missing requestHandler or method: doValidation").
      if (label === 'yaml') return new yamlWorker()
      return new editorWorker()
    }
  }

  loader.config({ monaco })

  // monaco-yaml starts its worker through monaco.editor.createWebWorker({ label, createData }).
  // Since monaco-editor 0.55 that call needs a ready Worker; the one that creates the worker from
  // MonacoEnvironment and sends createData is monaco.createWebWorker. Without this, YAML
  // validation, hover and completion ran nowhere ("Missing requestHandler or method: doValidation").
  const monacoForYaml = { ...monaco, editor: { ...monaco.editor, createWebWorker: monaco.createWebWorker } }
  configureMonacoYaml(monacoForYaml as unknown as typeof monaco, {
    enableSchemaRequest: false,
    hover: true,
    completion: true,
    validate: true
  })
}
