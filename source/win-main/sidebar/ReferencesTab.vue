<template>
  <div id="references-panel" role="tabpanel">
    <!-- References -->
    <h1>
      {{ referencesLabel }}
      <small v-if="references.length > 0" class="word-count">
        {{ wordCountLabel }}
      </small>
    </h1>
    <div id="references-list" ref="referencesList">
      <p v-if="references.length === 0">
        {{ emptyLabel }}
      </p>
      <div v-else class="csl-bib-body">
        <div
          v-for="(reference, index) in references"
          v-bind:key="index"
          class="reference"
          v-bind:class="{ 'current-reference': reference === currentReference }"
        >
          <!-- eslint-disable-next-line vue/no-v-html -- The bibliography entry has been sanitized. -->
          <div v-html="reference.html"></div>
          <button
            v-for="citekey in reference.citekeys"
            v-bind:key="citekey"
            type="button"
            v-bind:aria-label="trans('Open %s in Zotero', citekey)"
            v-on:click="openInZotero(citekey)"
          >
            {{ reference.citekeys.length === 1 ? openInZoteroLabel : trans('Open %s in Zotero', citekey) }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { trans } from '@common/i18n-renderer'
import { DP_EVENTS } from '@dts/common/documents'
import { type AnyDescriptor } from '@dts/common/fsal'
import { onMounted, ref, computed, watch } from 'vue'
import { type DocumentsUpdateContext } from 'source/app/service-providers/documents'
import { useConfigStore, useDocumentTreeStore, useWindowStateStore } from 'source/pinia'
import type { CiteprocProviderIPCAPI } from 'source/app/service-providers/citeproc'
import localiseNumber from 'source/common/util/localise-number'
import { hasMarkdownExt } from 'source/common/util/file-extention-checks'
import { getRendererBibliography } from '../util/workspace-citations'
import { sanitizeHTML } from 'source/common/util/sanitize-html'

const ipcRenderer = window.ipc
const documentTreeStore = useDocumentTreeStore()

const windowStateStore = useWindowStateStore()
const configStore = useConfigStore()

const bibliography = ref<{ database: string, result: [BibliographyOptions, string[]] }|undefined>(undefined)
const referencesList = ref<HTMLElement|null>(null)
let bibliographyRequest = 0

const referencesLabel = trans('References')
const emptyLabel = trans('There are no citations in this document.')
const openInZoteroLabel = trans('Open in Zotero')
const activeFile = computed(() => documentTreeStore.lastLeafActiveFile)

const references = computed(() => {
  if (bibliography.value === undefined) {
    return []
  }
  const [ options, entries ] = bibliography.value.result
  return entries.map((html, index) => ({
    html: sanitizeHTML(html),
    citekeys: [...new Set(options.entry_ids[index])]
  }))
})

const currentReference = computed(() => {
  const leaf = documentTreeStore.lastLeafId
  const citation = leaf === undefined ? undefined : windowStateStore.citationAtCursorByLeaf.get(leaf)
  if (citation !== undefined && citation.path === activeFile.value?.path) {
    return references.value.find(reference => reference.citekeys.includes(citation.citekey))
  }
  return undefined
})

const referencesVisible = computed(() =>
  configStore.config.window.sidebarVisible && configStore.config.window.currentSidebarTab === 'references'
)

watch([ currentReference, referencesVisible ], ([ reference, visible ]) => {
  if (reference !== undefined && visible) {
    referencesList.value?.querySelector('.current-reference')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}, { flush: 'post' })

function openInZotero (citekey: string): void {
  if (bibliography.value === undefined) {
    return
  }
  const { database } = bibliography.value
  ipcRenderer.invoke('application', { command: 'open-in-zotero', payload: { citekey, database } })
    .catch((err: unknown) => console.error(err))
}

// Provides an approximate word count. This can be used to, e.g., gauge how many
// words the list of references will contain, which can be important if a there
// is a limit that includes the bibliography that needs to be maintained.
const approximateWordCount = computed(() => {
  if (bibliography.value === undefined) {
    return 0
  }

  return bibliography.value.result[1].map(x => x.split(/\s+/g).length).reduce((p, c) => p + c, 0)
})

const wordCountLabel = computed(() => trans('circa %s words', localiseNumber(approximateWordCount.value)))

watch([ activeFile, () => windowStateStore.quartoProject?.bibliography[0] ], () => {
  bibliography.value = undefined
  updateBibliography().catch(e => console.error('Could not update bibliography', e))
})

onMounted(() => {
  ipcRenderer.on('documents-update', (e, payload: { event: DP_EVENTS, context: DocumentsUpdateContext }) => {
    const { event, context } = payload
    // Update the bibliography if the active file has been saved
    if (event === DP_EVENTS.FILE_SAVED) {
      const { filePath } = context

      if (filePath === activeFile.value?.path) {
        updateBibliography().catch(e => console.error('Could not update bibliography', e))
      }
    }
  })

  // Initial bibliography update
  updateBibliography().catch(e => console.error('Could not update bibliography', e))
})

/**
 * Updates the bibliography displayed in the sidebar based on the current
 * active file.
 */
async function updateBibliography (): Promise<void> {
  const request = ++bibliographyRequest
  const file = activeFile.value
  if (file === undefined || !hasMarkdownExt(file.path)) {
    bibliography.value = undefined
    return
  }

  const descriptor: AnyDescriptor|undefined = await ipcRenderer.invoke('fsal', {
    command: 'get-descriptor',
    payload: file.path
  })

  if (request !== bibliographyRequest) {
    return
  }

  if (descriptor === undefined || descriptor.type !== 'file') {
    bibliography.value = undefined
    return
  }

  const keys = descriptor.citekeys.slice()

  // Now also include potential nocite citations (see https://pandoc.org/MANUAL.html#including-uncited-items-in-the-bibliography)
  if (descriptor.frontmatter != null && 'nocite' in descriptor.frontmatter) {
    let nocite: string[]|string = descriptor.frontmatter.nocite

    if (Array.isArray(nocite)) {
      nocite = nocite.map(e => e.replace('@', '').trim())
    } else if (nocite.includes(',')) {
      nocite = nocite.split(',').map(e => e.replace('@', '').trim())
    } else {
      nocite = [] // Some error
    }

    keys.push(...nocite)
  }

  const database = getRendererBibliography(descriptor, windowStateStore.quartoProject)
  const result: [BibliographyOptions, string[]]|undefined = await ipcRenderer.invoke('citeproc-provider', {
    command: 'get-bibliography',
    payload: {
      database,
      citations: [...new Set(keys)]
    }
  } as CiteprocProviderIPCAPI)
  // A newer refresh can come from saving the same file or changing its library.
  if (request === bibliographyRequest) {
    bibliography.value = result === undefined ? undefined : { database, result }
  }
}
</script>

<style lang="css">
div#references-panel h1 {
  display: flex;
  gap: 4px;
  align-items: center;
  justify-content: space-between;

  small.word-count {
    font-size: 70%;
    font-style: italic;
    text-align: right;
  }
}

div#references-list div.csl-bib-body {
  .current-reference {
    background-color: color-mix(in srgb, var(--system-accent-color, var(--c-primary)) 18%, transparent);
    box-shadow: inset 3px 0 var(--system-accent-color, var(--c-primary));
    border-radius: 4px;
    scroll-margin-block: 8px;
  }

  .reference button {
    margin: 0 0.4em 0.8em 1.8em;
    font-size: 80%;
  }

  div.csl-entry {
    display: list-item;
    list-style-type: square;
    margin: 1em 0.2em 0.4em 1.8em;
    font-size: 80%;
    user-select: text;
    cursor: text;

    a { color: var(--blue-0); }
  }
  
}
</style>
