import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type DefaultValues, type FieldValues } from 'react-hook-form'
import type { z } from 'zod/mini'

export function useZodForm<I extends FieldValues, O extends FieldValues>(schema: z.ZodMiniType<O, I>, defaultValues: DefaultValues<NoInfer<I>>) {
  return useForm<I, unknown, O>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: 'onTouched',
    reValidateMode: 'onChange',
  })
}
