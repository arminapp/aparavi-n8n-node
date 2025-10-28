import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	NodeConnectionType,
	NodeOperationError,
} from 'n8n-workflow';

const { AparaviDTC: AparaviDTCClient } = require('aparavi-dtc-node-sdk');

export class AparaviDTC implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Aparavi DTC',
		name: 'aparaviDTC',
		icon: 'file:aparavi.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Run any Aparavi DTC workflow with custom pipelines or predefined operations',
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
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Custom Pipeline',
						value: 'customPipeline',
						description: 'Execute a custom workflow pipeline',
					},
					{
						name: 'Simple OCR',
						value: 'simpleOCR',
						description: 'Extract text from images using OCR',
					},
					{
						name: 'Simple Parse',
						value: 'simpleParse',
						description: 'Parse documents (PDF, DOCX, etc.)',
					},
					{
						name: 'Audio Transcribe',
						value: 'audioTranscribe',
						description: 'Transcribe audio files to text',
					},
					{
						name: 'Audio to Summary',
						value: 'audioSummary',
						description: 'Transcribe and summarize audio files',
					},
					{
						name: 'Anonymize PII',
						value: 'anonymizePII',
						description: 'Detect and anonymize PII/HIPAA data',
					},
					{
						name: 'Advanced Parser',
						value: 'advancedParser',
						description: 'Advanced document parsing with classification',
					},
				],
				default: 'customPipeline',
			},
			// Custom Pipeline Configuration
			{
				displayName: 'Pipeline Configuration',
				name: 'pipelineConfig',
				type: 'json',
				displayOptions: {
					show: {
						operation: ['customPipeline'],
					},
				},
				default: '{}',
				description: 'JSON configuration for the custom pipeline workflow',
				placeholder: '{ "components": [...] }',
			},
			// Input Type
			{
				displayName: 'Input Type',
				name: 'inputType',
				type: 'options',
				displayOptions: {
					show: {
						operation: ['customPipeline', 'simpleOCR', 'simpleParse', 'audioTranscribe', 'audioSummary', 'anonymizePII', 'advancedParser'],
					},
				},
				options: [
					{
						name: 'File Path/Glob',
						value: 'fileGlob',
						description: 'Process files using a file path or glob pattern',
					},
					{
						name: 'JSON/Text Input',
						value: 'jsonText',
						description: 'Process JSON object or text input directly',
					},
				],
				default: 'fileGlob',
			},
			// File Glob Input
			{
				displayName: 'File Path or Glob',
				name: 'fileGlob',
				type: 'string',
				displayOptions: {
					show: {
						inputType: ['fileGlob'],
					},
					hide: {
						operation: ['audioSummary'],
					},
				},
				default: '',
				placeholder: '/path/to/files/*.pdf or /path/to/file.json',
				description: 'File path or glob pattern for files to process',
			},
			// Audio file for summary (needs Gemini API)
			{
				displayName: 'Audio File Path or Glob',
				name: 'audioFileGlob',
				type: 'string',
				displayOptions: {
					show: {
						operation: ['audioSummary'],
						inputType: ['fileGlob'],
					},
				},
				default: '',
				placeholder: '/path/to/audio/*.mp3',
				description: 'Audio file path or glob pattern for files to process',
			},
			{
				displayName: 'Gemini API Key',
				name: 'geminiApiKey',
				type: 'string',
				displayOptions: {
					show: {
						operation: ['audioSummary'],
					},
				},
				default: '',
				description: 'Your Google Gemini API key for summarization',
				typeOptions: {
					password: true,
				},
			},
			// JSON/Text Input
			{
				displayName: 'Input Data',
				name: 'inputData',
				type: 'string',
				displayOptions: {
					show: {
						inputType: ['jsonText'],
					},
				},
				default: '',
				typeOptions: {
					rows: 10,
				},
				description: 'JSON object or text to process',
				placeholder: '{"key": "value"} or plain text',
			},
			// Options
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
						displayName: 'Wait for Completion',
						name: 'waitForCompletion',
						type: 'boolean',
						default: true,
						description: 'Whether to wait for the workflow to complete before returning results',
					},
					{
						displayName: 'Timeout (minutes)',
						name: 'timeout',
						type: 'number',
						default: 10,
						description: 'Maximum time to wait for workflow completion (in minutes)',
					},
					{
						displayName: 'Include Raw Response',
						name: 'includeRawResponse',
						type: 'boolean',
						default: false,
						description: 'Whether to include the raw API response in the output',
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

		// Get custom base URL from first item (assuming all items use same config)
		const customBaseUrl = this.getNodeParameter('options.customBaseUrl', 0) as string;
		
		// Initialize Aparavi DTC client with custom base URL if provided
		const client = new AparaviDTCClient(credentials.apiKey as string, customBaseUrl);
		
		// Log custom base URL usage
		if (customBaseUrl && customBaseUrl.trim() !== '') {
			console.log('🌐 Using custom base URL:', customBaseUrl);
		} else {
			console.log('🌐 Using default base URL: https://eaas-dev.aparavi.com');
		}

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				const inputType = this.getNodeParameter('inputType', i) as string;
				const options = this.getNodeParameter('options', i) as any;

				let result: any;

				switch (operation) {
					case 'customPipeline': {
						const pipelineConfigStr = this.getNodeParameter('pipelineConfig', i) as string;
						let pipelineConfig: any;

						try {
							pipelineConfig = JSON.parse(pipelineConfigStr);
						} catch (error) {
							throw new NodeOperationError(
								this.getNode(),
								`Invalid JSON in pipeline configuration: ${error instanceof Error ? error.message : String(error)}`
							);
						}

						if (inputType === 'fileGlob') {
							const fileGlob = this.getNodeParameter('fileGlob', i) as string;
							await client.executePipelineWorkflow(pipelineConfig);
							await new Promise(resolve => setTimeout(resolve, 2000));
							result = await client.sendPayloadToWebhook(fileGlob);
						} else {
							const inputData = this.getNodeParameter('inputData', i) as string;
							await client.executePipelineWorkflow(pipelineConfig);
							await new Promise(resolve => setTimeout(resolve, 2000));
							result = await client.sendTextToWebhook(inputData);
						}
						break;
					}

				case 'simpleOCR': {
					if (inputType === 'fileGlob') {
						const fileGlob = this.getNodeParameter('fileGlob', i) as string;
						console.log('🔍 Simple OCR - Processing file:', fileGlob);
						result = await client.executeSimpleOCR(fileGlob);
						console.log('✅ Simple OCR - Result:', JSON.stringify(result, null, 2));
					} else {
						throw new NodeOperationError(
							this.getNode(),
							'Simple OCR only supports file input. Please select "File Path/Glob" as input type.'
						);
					}
					break;
				}

				case 'simpleParse': {
					if (inputType === 'fileGlob') {
						const fileGlob = this.getNodeParameter('fileGlob', i) as string;
						console.log('📄 Simple Parse - Processing file:', fileGlob);
						result = await client.executeSimpleParse(fileGlob);
						console.log('✅ Simple Parse - Result:', JSON.stringify(result, null, 2));
					} else {
						throw new NodeOperationError(
							this.getNode(),
							'Simple Parse only supports file input. Please select "File Path/Glob" as input type.'
						);
					}
					break;
				}

					case 'audioTranscribe': {
						if (inputType === 'fileGlob') {
							const fileGlob = this.getNodeParameter('fileGlob', i) as string;
							result = await client.executeSimpleAudioTranscribe(fileGlob);
						} else {
							throw new NodeOperationError(
								this.getNode(),
								'Audio Transcribe only supports file input. Please select "File Path/Glob" as input type.'
							);
						}
						break;
					}

					case 'audioSummary': {
						const geminiApiKey = this.getNodeParameter('geminiApiKey', i) as string;
						if (!geminiApiKey) {
							throw new NodeOperationError(
								this.getNode(),
								'Gemini API key is required for Audio to Summary operation'
							);
						}

						if (inputType === 'fileGlob') {
							const audioFileGlob = this.getNodeParameter('audioFileGlob', i) as string;
							result = await client.executeAudioToSummaryPipeline(geminiApiKey, audioFileGlob);
						} else {
							throw new NodeOperationError(
								this.getNode(),
								'Audio to Summary only supports file input. Please select "File Path/Glob" as input type.'
							);
						}
						break;
					}

					case 'anonymizePII': {
						if (inputType === 'jsonText') {
							const inputData = this.getNodeParameter('inputData', i) as string;
							result = await client.executeAnonymizePiiDirect(inputData);
						} else {
							const fileGlob = this.getNodeParameter('fileGlob', i) as string;
							result = await client.executeAnonymizePii(fileGlob);
						}
						break;
					}

					case 'advancedParser': {
						const advancedParserPipeline = require('aparavi-dtc-node-sdk/predefinedPipelines/advanced_parser.json');

						if (inputType === 'fileGlob') {
							const fileGlob = this.getNodeParameter('fileGlob', i) as string;
							await client.executePipelineWorkflow(advancedParserPipeline);
							await new Promise(resolve => setTimeout(resolve, 2000));
							result = await client.sendPayloadToWebhook(fileGlob);
						} else {
							const inputData = this.getNodeParameter('inputData', i) as string;
							await client.executePipelineWorkflow(advancedParserPipeline);
							await new Promise(resolve => setTimeout(resolve, 2000));
							result = await client.sendTextToWebhook(inputData);
						}
						break;
					}

					default:
						throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`);
				}

				// Prepare output
				const outputData: any = {
					operation,
					result,
				};

				if (options.includeRawResponse) {
					outputData.rawResponse = result;
				}

				returnData.push({
					json: outputData,
					pairedItem: { item: i },
				});

			} catch (error) {
				// Clean up on error
				try {
					await client.tearDown();
				} catch (cleanupError) {
					// Ignore cleanup errors
				}

				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: error instanceof Error ? error.message : String(error),
							operation: this.getNodeParameter('operation', i),
						},
						pairedItem: { item: i },
					});
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`Failed to execute operation: ${error instanceof Error ? error.message : String(error)}`
					);
				}
			}
		}

		// Clean up client
		try {
			await client.tearDown();
		} catch (error) {
			// Ignore cleanup errors
		}

		return [returnData];
	}
}
