// Vite cannot bundle monaco-yaml's worker straight from node_modules ("Unexpected usage"), so it
// is re-exported from a project file and imported with ?worker (see the monaco-yaml README).
import 'monaco-yaml/yaml.worker.js'
