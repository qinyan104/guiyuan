package com.genealogy.server.config;

import com.fasterxml.jackson.core.StreamReadConstraints;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

import java.io.IOException;
import java.nio.file.Paths;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    @Value("${app.upload.dir:uploads}")
    private String uploadDir;

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        String avatarUploadPath = "file:" + Paths.get(uploadDir, "avatars").toAbsolutePath() + "/";
        registry.addResourceHandler("/api/photos/avatars/**")
                .addResourceLocations(avatarUploadPath);

        // 便携包 / 桌面版是单进程部署：前端产物随 jar 一起分发（classpath:/static/），
        // 命中真实文件就返回文件；前端路由（如 /publication/12）回退到 index.html。
        // /api 不参与回退，接口 404 仍由控制器/错误处理决定。
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .resourceChain(true)
                .addResolver(new SpaPathResourceResolver());
    }

    /** 静态资源优先，其后退回前端入口；index.html 不存在时（开发态由 Vite 提供）返回 404。 */
    static class SpaPathResourceResolver extends PathResourceResolver {
        @Override
        protected Resource getResource(String resourcePath, Resource location) throws IOException {
            Resource requested = location.createRelative(resourcePath);
            if (requested.exists() && requested.isReadable()) {
                return requested;
            }
            if (resourcePath.startsWith("api/")) {
                return null;
            }
            Resource index = new ClassPathResource("/static/index.html");
            return index.exists() ? index : null;
        }
    }

    @Bean
    public Jackson2ObjectMapperBuilderCustomizer streamReadConstraintsCustomizer() {
        return builder -> builder.postConfigurer(objectMapper ->
                objectMapper.getFactory().setStreamReadConstraints(
                        StreamReadConstraints.builder()
                                .maxStringLength(1_000_000) // 1 MB - ample for genealogy data
                                .maxNestingDepth(100)
                                .maxNumberLength(100)
                                .build()
                )
        );
    }
}
