import { z, type ZodError } from 'zod';

const messageText = z.string().trim().min(1);
export const GadgetMessageSchema = z
    .object({
        'zh-cn': messageText,
        main: messageText.optional(),
        'zh-hans': messageText.optional(),
        'zh-tw': messageText.optional(),
        'zh-hant': messageText.optional(),
        'zh-hk': messageText.optional(),
    })
    .strict();

const descriptionText = z
    .object({
        name: messageText,
        desc: messageText.optional(),
        warn: messageText.optional(),
        remind: messageText.optional(),
    })
    .strict();
const override = descriptionText.partial().optional();

export type GadgetMessage = z.infer<typeof GadgetMessageSchema>;

/**
 * Schema for an individual gadget's `definition.toml` file.
 * Mirrors `.vscode/schemas/gadget-definition.json`.
 */
export const GadgetDefinitionSchema = z
    .object({
        description: descriptionText
            .extend({
                external: z.boolean().optional(),
                doc: messageText.optional(),
                main: override,
                'zh-hans': override,
                'zh-tw': override,
                'zh-hant': override,
                'zh-hk': override,
            })
            .optional(),
        ResourceLoader: z.boolean().default(true),
        hidden: z.boolean().default(false),
        default: z.boolean().default(false),
        supportsUrlLoad: z.boolean().optional(),
        skins: z.array(z.string()).optional(),
        actions: z.array(z.string()).optional(),
        categories: z.array(z.string()).optional(),
        namespaces: z.array(z.number()).optional(),
        contentModels: z.array(z.string()).optional(),
        type: z.enum(['general', 'styles']).default('general'),
        package: z.boolean().optional(),
        rights: z.array(z.string()).default([]),
        peers: z.array(z.string()).optional(),
        dependencies: z.array(z.string()).default([]),
        enable: z.boolean().default(true),
        files: z
            .array(
                z
                    .string()
                    .min(1)
                    .refine(
                        file => !file.includes('/') && !file.includes('\\') && !file.includes('..'),
                        'file must be a plain filename without path traversal',
                    ),
            )
            .min(1, 'files must contain at least one entry')
            .optional(),
    })
    .strict();

/**
 * Schema for `src/gadgets/Gadgets-definition-list.toml`.
 * Mirrors `.vscode/schemas/gadgets-definition-list.json`.
 */
export const GadgetListSchema = z
    .object({
        sections: z.array(
            z
                .object({
                    section: z.string().regex(/^[a-zA-Z0-9_-]+$/u),
                    title: messageText,
                    gadgets: z.array(z.string().min(1)).min(1),
                })
                .strict(),
        ),
    })
    .strict();

/**
 * Schema for deployment environment variables.
 */
export const DeployEnvSchema = z.object({
    USERAGENT: z.string().min(1, 'USERAGENT is required'),
    PASSWORD: z.string().min(1, 'PASSWORD is required'),
});

export type GadgetDefinition = z.infer<typeof GadgetDefinitionSchema>;
export type GadgetList = z.infer<typeof GadgetListSchema>['sections'];
export type GadgetConfig = Omit<GadgetDefinition, 'enable' | 'files' | 'description'>;
export type DeployEnv = z.infer<typeof DeployEnvSchema>;

export interface GadgetSetting {
    name: string;
    dirPath: string;
    description?: GadgetDefinition['description'];
    config: GadgetConfig;
    enable: boolean;
    files: string[];
}

export const formatZodError = (err: ZodError): string =>
    err.issues.map(issue => `${issue.path.join('.') || '<root>'}: ${issue.message}`).join('; ');
