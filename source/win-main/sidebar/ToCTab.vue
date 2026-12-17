<template>
  <div
    v-if="!embedded || tableOfContents?.length"
    v-bind:role="embedded ? 'group' : 'tabpanel'"
    v-bind:aria-label="embedded ? trans('Table of contents') : undefined"
    v-bind:class="{ 'chapter-outline': embedded }"
  >
    <!-- Table of Contents -->
    <h1 v-if="!embedded">
      {{ titleOrTocLabel }}
    </h1>
    <!-- Show the ToC entries -->
    <div
      v-for="(entry, idx) of tableOfContents"
      v-bind:key="idx"
      v-bind:data-line="entry.line"
      v-bind:class="'toc-entry-container toc-heading-' + entry.level"
      role="button"
      tabindex="0"
      v-bind:aria-current="idx === activeIndex ? 'location' : undefined"
      draggable="true"
      v-on:keydown.enter.self.prevent="emit('jump-to-line', entry.line)"
      v-on:keydown.space.self.prevent="emit('jump-to-line', entry.line)"
      v-on:click="emit('jump-to-line', entry.line)"
      v-on:dragstart="startDragging"
      v-on:dragover="dragOver"
      v-on:drop="drop"
    >
      <div class="toc-level">
        {{ entry.renderedLevel }}
      </div>
      <div
        v-bind:class="{ 'toc-entry': true, 'toc-entry-active': idx === activeIndex }"
        v-bind:data-line="entry.line"
      >
        <!-- eslint-disable-next-line vue/no-v-html NOTE we can only disable this error here since the entries are run through DOMPurify. -->
        <span v-if="tocEntryHTML[idx] !== undefined" v-html="tocEntryHTML[idx]"></span>
        <span v-else>{{ entry.text }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { trans } from '@common/i18n-renderer'
import { ref, computed, watch, shallowRef } from 'vue'
import { CITEPROC_MAIN_DB } from '@dts/common/citeproc'
import { type AnyDescriptor } from '@dts/common/fsal'
import { md2html } from '@common/modules/markdown-utils'
import { useConfigStore, useDocumentTreeStore, useWindowStateStore } from 'source/pinia'
import { sanitizeHTML } from 'source/common/util/sanitize-html'
import { getRendererBibliography } from '../util/workspace-citations'

defineProps<{ embedded?: boolean }>()

const ipcRenderer = window.ipc
const windowStateStore = useWindowStateStore()
const documentTreeStore = useDocumentTreeStore()
const configStore = useConfigStore()

const emit = defineEmits<{
  (e: 'move-section', data: { from: number, to: number }): void
  (e: 'jump-to-line', line: number): void
}>()

const activePath = computed(() => documentTreeStore.lastLeafActiveFile?.path)
const outline = computed(() => {
  const leaf = documentTreeStore.lastLeafId
  const current = leaf === undefined ? undefined : windowStateStore.outlinesByLeaf.get(leaf)
  return current?.path === activePath.value ? current : undefined
})
const tableOfContents = computed(() => outline.value?.entries)
const activeIndex = computed(() => {
  const current = outline.value
  return current?.entries.findLastIndex(entry => entry.line <= current.cursorLine) ?? -1
})

const activeFileDescriptor = shallowRef<AnyDescriptor>()
watch(activePath, async (path, _, onCleanup) => {
  activeFileDescriptor.value = undefined
  if (path === undefined) {
    return
  }
  let cancelled = false
  onCleanup(() => { cancelled = true })
  try {
    const descriptor: AnyDescriptor|undefined = await ipcRenderer.invoke('fsal', {
      command: 'get-descriptor',
      payload: path
    })
    if (!cancelled) {
      activeFileDescriptor.value = descriptor
    }
  } catch (error) {
    console.error('Could not read the file metadata for the table of contents', error)
  }
}, { immediate: true })

const titleOrTocLabel = computed(() => {
  const descriptor = activeFileDescriptor.value
  const title: unknown = descriptor?.type === 'file' ? descriptor.frontmatter?.title : undefined
  return typeof title === 'string' && title.length > 0 ? title : trans('Table of contents')
})

const library = computed(() => {
  const descriptor = activeFileDescriptor.value
  return descriptor?.type === 'file'
    ? getRendererBibliography(descriptor, windowStateStore.quartoProject)
    : CITEPROC_MAIN_DB
})

const tocEntryHTML = ref<string[]>([])
watch([ tableOfContents, library, () => configStore.config.zkn.linkFormat ], async ([ entries, db, zknLinkFormat ], _, onCleanup) => {
  let cancelled = false
  onCleanup(() => { cancelled = true })
  tocEntryHTML.value = []
  if (entries === undefined || entries.length === 0) {
    return
  }

  try {
    const onCitation = window.getCitationCallback(db)
    const html = await Promise.all(entries.map(entry => md2html(entry.text, { onCitation, zknLinkFormat })))
    if (!cancelled) {
      tocEntryHTML.value = html.map(value => sanitizeHTML(value))
    }
  } catch (error) {
    console.error('Could not render the table of contents', error)
  }
}, { immediate: true })

function startDragging (event: DragEvent): void {
  if (event.currentTarget === null) {
    return
  }
  const fromLine = (event.currentTarget as HTMLElement).dataset.line
  if (fromLine !== undefined) {
    event.dataTransfer?.setData('x-zettlr/toc-drag', fromLine)
  }
}

function dragOver (event: DragEvent): void {
  const elem = document.querySelectorAll('.toc-entry-container')
  elem.forEach(e => e.classList.remove('toc-drop-effect'))
  const container = event.currentTarget as HTMLElement
  container.classList.add('toc-drop-effect')
}

function drop (event: DragEvent): void {
  if (event.currentTarget === null || event.dataTransfer === null) {
    return
  }

  const container = event.currentTarget as HTMLElement
  container.classList.remove('toc-drop-effect')

  if (container.dataset.line === undefined) {
    return
  }

  const fromLine = parseInt(event.dataTransfer.getData('x-zettlr/toc-drag'), 10)
  const toLine = parseInt(container.dataset.line, 10)
  if (!Number.isInteger(fromLine) || fromLine === toLine) {
    return
  }

  const actualToLine = findEndOfEntry(toLine)
  if (actualToLine === undefined) {
    console.warn('Could not move section: Could not find correct target line')
    return
  }

  emit('move-section', { from: fromLine, to: actualToLine })
}

function findEndOfEntry (originalToLine: number): number|undefined {
  if (tableOfContents.value == null) {
    return
  }

  const idx = tableOfContents.value.findIndex(elem => elem.line === originalToLine)

  if (idx < 0) {
    return
  }

  if (idx === tableOfContents.value.length - 1) {
    return -1
  } else {
    return tableOfContents.value[idx + 1].line
  }
}
</script>

<style lang="less">
.chapter-outline {
  margin-block: 4px 8px;
  margin-inline-start: 12px;
  padding-inline-start: 4px;
  border-inline-start: 1px solid color-mix(in srgb, currentColor 20%, transparent);
  font-size: 0.9em;

  div.toc-entry-container {
    margin-bottom: 0;
    padding-block: 3px;
    cursor: pointer;
  }

  .toc-entry p {
    margin: 0;
  }
}

div.toc-entry-container {
  display: flex;
  margin-bottom: 10px;
  border-bottom: 2px solid transparent;
  
  &.toc-heading-1 { margin-left: 0px; }
  &.toc-heading-2 { margin-left: 10px; }
  &.toc-heading-3 { margin-left: 20px; }
  &.toc-heading-4 { margin-left: 30px; }
  &.toc-heading-5 { margin-left: 40px; }
  &.toc-heading-6 { margin-left: 50px; }
  
  // Add a neat little effect to the table of content entries as you drag them
  &.toc-drop-effect {
    border-bottom-color: rgb(40, 100, 255);
  }

  div.toc-level {
    flex-shrink: 1;
    padding: 0px 5px;
    font-weight: bold;
    color: var(--system-accent-color, --c-primary);
  }

  div.toc-entry {
    flex-grow: 3;
    cursor: pointer;
    &:hover { text-decoration: underline; }
  }

  div.toc-entry-active {
    font-weight: bold;
    color: var(--system-accent-color);
  }
}
</style>
