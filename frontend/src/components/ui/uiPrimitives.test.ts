import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  Separator,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from './index'

describe('shadcn-vue UI primitives', () => {
  it('renders Button with variant and size classes', () => {
    const wrapper = mount(Button, {
      props: { variant: 'destructive', size: 'sm' },
      slots: { default: '删除' },
    })
    expect(wrapper.attributes('data-slot')).toBe('button')
    expect(wrapper.text()).toBe('删除')
    expect(wrapper.classes()).toContain('bg-destructive')
    expect(wrapper.classes()).toContain('h-8')
  })

  it('renders Badge variants', () => {
    const wrapper = mount(Badge, {
      props: { variant: 'success', size: 'lg' },
      slots: { default: '在世' },
    })
    expect(wrapper.attributes('data-slot')).toBe('badge')
    expect(wrapper.text()).toBe('在世')
    expect(wrapper.classes()).toContain('text-success-strong')
  })

  it('renders Card composition slots', () => {
    const wrapper = mount({
      components: { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter },
      template: `
        <Card>
          <CardHeader>
            <CardTitle>标题</CardTitle>
            <CardDescription>描述</CardDescription>
          </CardHeader>
          <CardContent>正文</CardContent>
          <CardFooter>操作</CardFooter>
        </Card>
      `,
    })
    expect(wrapper.find('[data-slot="card"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="card-title"]').text()).toBe('标题')
    expect(wrapper.find('[data-slot="card-description"]').text()).toBe('描述')
    expect(wrapper.find('[data-slot="card-content"]').text()).toBe('正文')
    expect(wrapper.find('[data-slot="card-footer"]').text()).toBe('操作')
  })

  it('emits modelValue updates from Input and Textarea', async () => {
    const input = mount(Input, { props: { modelValue: '初始' } })
    await input.setValue('更新后')
    expect(input.emitted('update:modelValue')?.[0]).toEqual(['更新后'])

    const textarea = mount(Textarea, { props: { modelValue: '备注' } })
    await textarea.setValue('新备注')
    expect(textarea.emitted('update:modelValue')?.[0]).toEqual(['新备注'])
  })

  it('renders Alert, Label, Separator, Skeleton, Switch, Checkbox, Table, and Tabs', () => {
    const wrapper = mount({
      components: {
        Alert,
        AlertTitle,
        AlertDescription,
        Label,
        Separator,
        Skeleton,
        Switch,
        Checkbox,
        Table,
        TableHeader,
        TableBody,
        TableRow,
        TableHead,
        TableCell,
        Tabs,
        TabsList,
        TabsTrigger,
        TabsContent,
      },
      template: `
        <div>
          <Alert variant="info"><AlertTitle>提示</AlertTitle><AlertDescription>内容</AlertDescription></Alert>
          <Label for="demo">标签</Label>
          <Separator />
          <Skeleton class="h-4 w-16" />
          <Switch :modelValue="true" />
          <Checkbox :modelValue="true" />
          <Table>
            <TableHeader><TableRow><TableHead>列</TableHead></TableRow></TableHeader>
            <TableBody><TableRow><TableCell>值</TableCell></TableRow></TableBody>
          </Table>
          <Tabs defaultValue="a">
            <TabsList><TabsTrigger value="a">A</TabsTrigger></TabsList>
            <TabsContent value="a">面板 A</TabsContent>
          </Tabs>
        </div>
      `,
    })

    expect(wrapper.find('[data-slot="alert"]').text()).toContain('提示')
    expect(wrapper.find('[data-slot="label"]').text()).toBe('标签')
    expect(wrapper.find('[data-slot="separator"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="skeleton"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="switch"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="checkbox"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="table"]').text()).toContain('值')
    expect(wrapper.find('[data-slot="tabs"]').text()).toContain('面板 A')
  })
})
