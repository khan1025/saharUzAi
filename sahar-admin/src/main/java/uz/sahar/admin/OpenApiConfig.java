package uz.sahar.admin;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.headers.Header;
import io.swagger.v3.oas.models.media.IntegerSchema;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springdoc.core.customizers.OpenApiCustomizer;

@Configuration
public class OpenApiConfig {

    private static final String SCHEME = "bearerAuth";

    @Bean
    public OpenAPI saharOpenAPI() {
        return new OpenAPI()
                .info(new Info()
                        .title("Sahar Admin API")
                        .version("9.3.7")
                        .description(
                            "Sahar ERP, POS, CRM and AI Backend API"))
                .components(new Components()
                        .addSecuritySchemes(
                            SCHEME,
                            new SecurityScheme()
                                .type(SecurityScheme.Type.HTTP)
                                .scheme("bearer")
                                .bearerFormat("JWT")));
    }

    @Bean
    public OpenApiCustomizer securityDocumentation() {
        return api -> {
            if (api.getPaths() == null) {
                return;
            }

            api.getPaths().forEach((path, item) -> {

                if (path.startsWith("/api/v1/")) {
                    item.readOperations().forEach(operation ->
                        operation.addSecurityItem(
                            new SecurityRequirement()
                                .addList(SCHEME)));
                }

                if (path.equals("/api/auth/login")
                        && item.getPost() != null) {

                    var responses = item.getPost().getResponses();

                    if (responses == null) {
                        responses = new io.swagger.v3.oas.models
                                .responses.ApiResponses();
                        item.getPost().setResponses(responses);
                    }

                    responses.addApiResponse(
                        "400",
                        new ApiResponse().description(
                            "Invalid JSON or validation error"));

                    responses.addApiResponse(
                        "401",
                        new ApiResponse().description(
                            "Invalid credentials"));

                    responses.addApiResponse(
                        "429",
                        new ApiResponse()
                            .description("Too many login attempts")
                            .addHeaderObject(
                                "Retry-After",
                                new Header()
                                    .description(
                                        "Seconds until retry is allowed")
                                    .schema(new IntegerSchema())));
                }
            });
        };
    }
}
