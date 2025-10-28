import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	NodeConnectionType,
	NodeOperationError,
} from 'n8n-workflow';

const AparaviDTC = require('aparavi-dtc-node-sdk');

export class AparaviPII implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Aparavi DTC',
		name: 'aparaviPII',
		icon: 'file:aparavi.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["piiType"]}}',
		description: 'Censor PII using Aparavi DTC with flexible input handling',
		defaults: {
			name: 'Aparavi DTC',
		},
		inputs: [NodeConnectionType.Main],
		outputs: [NodeConnectionType.Main],
		credentials: [
			{
				name: 'aparaviApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'PII Type',
				name: 'piiType',
				type: 'options',
				options: [
					{
						name: 'USA PII',
						value: 'usa',
						description: 'Detect and censor USA-specific PII (SSN, driver license, etc.)',
					},
					{
						name: 'International PII',
						value: 'international',
						description: 'Detect and censor international PII (passport, phone, etc.)',
					},
					{
						name: 'Healthcare Data (HIPAA)',
						value: 'hipaa',
						description: 'Detect and censor healthcare data under HIPAA regulations',
					},
				],
				default: 'usa',
			},
			{
				displayName: 'Input Data',
				name: 'inputData',
				type: 'options',
				options: [
					{
						name: 'Auto-detect',
						value: 'auto',
						description: 'Automatically detect input type and process accordingly',
					},
					{
						name: 'All Fields',
						value: 'all',
						description: 'Process all fields in objects/arrays',
					},
					{
						name: 'Specific Fields',
						value: 'specific',
						description: 'Process only specified fields',
					},
				],
				default: 'auto',
			},
			{
				displayName: 'Fields to Process',
				name: 'fieldsToProcess',
				type: 'string',
				displayOptions: {
					show: {
						inputData: ['specific'],
					},
				},
				default: '',
				placeholder: 'e.g., name,email,phone,address',
				description: 'Comma-separated list of field names to process. Leave empty to process all fields.',
			},
			{
				displayName: 'Censor Character',
				name: 'censorChar',
				type: 'string',
				default: '█',
				description: 'Character to use for censoring PII',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Custom Base URL',
						name: 'customBaseUrl',
						type: 'string',
						default: '',
						placeholder: 'https://eaas-dev.aparavi.com',
						description: 'Override the default Aparavi API base URL (leave empty to use default)',
					},
					{
						displayName: 'Preserve Structure',
						name: 'preserveStructure',
						type: 'boolean',
						default: false,
						description: 'Whether to preserve the original data structure',
					},
					{
						displayName: 'Include Metadata',
						name: 'includeMetadata',
						type: 'boolean',
						default: false,
						description: 'Whether to include PII detection metadata in the output',
					},
					{
						displayName: 'Batch Size',
						name: 'batchSize',
						type: 'number',
						default: 10,
						description: 'Number of items to process in each batch (for arrays)',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		// Get credentials
		const credentials = await this.getCredentials('aparaviApi');
		if (!credentials?.apiKey) {
			throw new NodeOperationError(this.getNode(), 'Aparavi API credentials are required');
		}


		// Get parameters from first item (assuming all items use same config)
		const piiType = this.getNodeParameter('piiType', 0) as string;
		const inputDataMode = this.getNodeParameter('inputData', 0) as string;
		const fieldsToProcess = inputDataMode === 'specific' ? this.getNodeParameter('fieldsToProcess', 0) as string : '';
		const censorChar = this.getNodeParameter('censorChar', 0, '█') as string;
		const options = this.getNodeParameter('options', 0) as any;

		// Create pipeline configuration based on PII type
		const classificationMap: { [key: string]: { name: string; description: string } } = {
			usa: {
				name: 'United States Personal Data Policy',
				description: 'Detects personal data applicable to United States Federal and State laws',
			},
			international: {
				name: 'International Personal Data Policy',
				description: 'Detects international personal data including passport, phone, addresses',
			},
			hipaa: {
				name: 'HIPAA Healthcare Data Policy',
				description: 'Detects healthcare data under HIPAA regulations',
			},
		};

		const classification = classificationMap[piiType] || classificationMap.usa;

		const pipelineConfig = {
			components: [
				{
					id: 'webhook_1',
					provider: 'webhook',
					config: {
						hideForm: true,
						mode: 'Source',
						type: 'webhook',
					},
				},
				{
					id: 'classify_1',
					provider: 'classify',
					config: {
						classifications: [classification],
					},
				},
				{
					id: 'anonymize_text_1',
					provider: 'anonymize_text',
					config: {
						profile: 'glinerMergedLarge',
						glinerMergedLarge: {
							anonymizeChar: censorChar,
						},
					},
				},
				{
					id: 'response_1',
					provider: 'response',
					config: {
						lanes: [],
					},
				},
			],
		};

		// Get custom base URL from first item (assuming all items use same config)
		const customBaseUrl = this.getNodeParameter('options.customBaseUrl', 0) as string;
		
		// Initialize Aparavi DTC client with custom base URL if provided
		const client = new AparaviDTC(credentials.apiKey as string, customBaseUrl);
		
		// Log custom base URL usage
		if (customBaseUrl && customBaseUrl.trim() !== '') {
			console.log('🌐 Using custom base URL:', customBaseUrl);
		} else {
			console.log('🌐 Using default base URL: https://eaas-dev.aparavi.com');
		}

		for (let i = 0; i < items.length; i++) {
			try {
				let inputData = items[i].json;

				// Handle specific fields processing
				if (inputDataMode === 'specific' && fieldsToProcess) {
					const fields = fieldsToProcess.split(',').map(f => f.trim());
					const filteredData: any = {};

					if (typeof inputData === 'object' && inputData !== null) {
						fields.forEach(field => {
							if (field in inputData) {
								filteredData[field] = inputData[field];
							}
						});
					}

					inputData = filteredData;
				}

				// Start task with pipeline configuration
				await client.startTask(pipelineConfig);

				// Convert data to JSON string for processing
				const dataString = typeof inputData === 'string' ? inputData : JSON.stringify(inputData);

				// Send data to webhook for processing
				// Note: This might need to write to a temp file depending on SDK implementation
				const result = await client.sendToWebhook(dataString);

				// Prepare output data
				const outputData: any = {};

				if (options.preserveStructure) {
					outputData.original = items[i].json;
					outputData.censored = result;
				} else {
					Object.assign(outputData, result);
				}

				if (options.includeMetadata) {
					outputData._metadata = {
						piiType: piiType,
						processedAt: new Date().toISOString(),
						classification: classification.name,
					};
				}

				returnData.push({
					json: outputData,
					pairedItem: { item: i },
				});

				// Clean up task
				await client.deleteTask();
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: error instanceof Error ? error.message : String(error),
							original: items[i].json,
						},
						pairedItem: { item: i },
					});
				} else {
					throw new NodeOperationError(this.getNode(), `Failed to process item ${i}: ${error instanceof Error ? error.message : String(error)}`);
				}
			}
		}

		return [returnData];
	}
}
